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
//   issued    Issued Permits 50,000, one inspection summary each that
//             together count 100,000 completed inspections, 3 contacts each
//   siteplan  Site Plan 2,000 records with 25,000 LM subtasks
//   combined  all of the above in one page
//   certificates     Certificate of Occupancy 5,279 permits (the CO1
//                    population), made from the CO2 decision cases
//   certificates20k  the same view at its 20,000-row budget, every permit
//                    with three to six related trade permits
// The certificate workloads time the first open of the tab (cold, a fresh
// browser context) and the same steps again in that page (warm): open,
// search, a group filter and a refresh, in pairs, so one run gives both.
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
// measures another built page. Set BASELINE_VERSION to label that build. Slow is
// reported, never a failure; a page error, a crash or a wrong row count fails
// the run, because a fast partial answer is not a measurement.
'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), os = require('node:os');
const scale = require('./scale_audit.cjs');
const ownership = require('./issued_ownership.cjs');
const root = path.join(__dirname, '..');
const fixture = name => fs.readFileSync(path.join(root, 'tests', 'fixtures', name), 'utf8');

const SIZES = {main: 2000, issued: 50000, sitePlan: 2000, siteSubtasks: 25000, smallMain: 20,
  certificates: 5279, certificatesMax: 20000};

// CO2 (7.29): the certificate answer at scale, made from the decision cases'
// own answer rows (tools/make_co_cases.py) so every group, flag and odd value
// is in the mix. Each copy gets its own record number and related-record
// numbers; `extraTrades` adds that many more related permits (0 to 3, by
// row) so the 20,000-row case carries three to six trades per permit.
function certificatesXml(n, extraTrades){
  const xml = fixture('co_cases_answer.xml'), rows = xml.match(/<Details\b[^>]*\/>/g);
  const head = xml.slice(0, xml.indexOf(rows[0])), tail = xml.slice(xml.lastIndexOf(rows[rows.length - 1]) + rows[rows.length - 1].length);
  const trades = ['BLDNRE~New Electrical', 'BLDNRH~New HVAC', 'BLDNRP~New Plumbing'];
  const out = [];
  for (let i = 0; i < n; i++) {
    const num = String(i).padStart(5, '0');
    let row = rows[i % rows.length]
      .replace(/RecordID="(\s*\w+)-2099-\d+(\s*)"/i, 'RecordID="$1-2099-' + num + '$2"')
      .replace(/AccelaID3="\d+"/, 'AccelaID3="' + num + '"')
      .replace(/(BLDN\w\w)-2099-\d{5}(\d\d)/g, '$1-2099-' + num + '$2');
    if (extraTrades) {
      const more = [];
      for (let k = 0; k < i % (extraTrades + 1); k++)
        more.push(trades[k % 3].replace('~', '-2099-' + num + String(50 + k) + '~') + '~Issued~Approved~2026-10-10');
      if (more.length) row = / Links="/.test(row) ? row.replace(/ Links="([^"]*)"/, (m, l) => ' Links="' + (l ? l + '|' : '') + more.join('|') + '"')
        : row.replace(/\s*\/>$/, ' Links="' + more.join('|') + '" />');
    }
    out.push(row);
  }
  return head + out.join('\n') + tail;
}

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

// IPERF (7.33): what a correct Issued Permits answer is, worked out here from
// the generator's own inputs (scale_audit.issuedRow and the answers built
// from it) and the documented rules (10-config.js CONFIG.ISSUED.QUEUES,
// 59a-issued.js), never read from the page. A timed step only counts when
// the page then shows exactly this: every queue's total, the full ordered
// list, the companions on every permit, each search and an exact staff
// filter. The checks run after the timed interval. BASELINE_MUTATE=1 serves
// one changed inspection date the expectations do not know about, and the
// run must fail: proof that the checks can catch a wrong answer.
const ISSUED_RULES = {noInspectionAfter: 90, nextAfter: 45, failedAfter: 30,
  expire: [21, 24], renewal: [24, 28], expired: [28, 1200], pageRows: 1000};   // expired: no upper end since December 24, 2026
function localDayDiff(iso, now){
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(y, m - 1, d)) / 86400000);
}
function localMonthsBefore(now, months){
  const y = now.getFullYear(), m = now.getMonth() - months, last = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(now.getDate(), last)).getTime();
}
const usDate = iso => iso.slice(5, 7) + '/' + iso.slice(8, 10) + '/' + iso.slice(0, 4);
function issuedExpect(n, now){
  const R = ISSUED_RULES, permits = [];
  const mb = k => localMonthsBefore(now, k);
  for (let r = 0; r < n; r++) {
    const {id, day, done, age} = scale.issuedRow(r), issued = day(age).slice(0, 10);
    const pending = r % 3 ? 0 : 1, last = done ? day(Math.min(age, r % 90)).slice(0, 10) : null;
    const days = localDayDiff(issued, now), lastDays = last ? localDayDiff(last, now) : null;
    const [y, m, d] = issued.split('-').map(Number), at = new Date(y, m - 1, d).getTime();
    permits.push({r, id, days, queues: {
      needinsp: done === 0 && days > R.noInspectionAfter,
      nextinsp: done > 0 && lastDays > R.nextAfter,
      failinsp: done > 0 && !pending && r % 4 === 0 && lastDays > R.failedAfter,
      expiring: at <= mb(R.expire[0]) && at >= mb(R.expire[1]),
      renewal: at < mb(R.renewal[0]) && at >= mb(R.renewal[1]),
      expired: at < mb(R.expired[0]) && at >= mb(R.expired[1])},
      // Everything the generator gave this permit that a search reads.
      text: [id, (100 + r) + ' Example Ave', 'Synthetic issued permit ' + r, 'Example Inspector ' + (r % 25),
        'Example Builder ' + (r % 300), 'Pat Example ' + (r % 500), 'pat' + (r % 500) + '@example.com',
        '(608) 555-0100 6085550100 (608) 555-0101 6085550101 (608) 555-0102 6085550102',
        // The inspection summary as the row says it (59a-issued.js), dates as
        // staff read them (MM/DD/YYYY).
        last ? 'Last inspection ' + usDate(last) + ' (' + (r % 4 ? 'Approved' : 'Failed') + ', Example Framing)' : '',
        pending ? 'next scheduled ' + usDate(day(-3).slice(0, 10)) : ''].join(' ').toLowerCase(),
      staff: 'Example Inspector ' + (r % 25),
      // IWF-A (7.37): what this one permit must show, in the shape
      // tools/issued_ownership.cjs pageFacts reads back. The professional and
      // the record contact share a name and an email but not a phone, so
      // both are kept; the application contact is the designer.
      facts: {address: (100 + r) + ' Example Ave', staff: 'Example Inspector ' + (r % 25),
        contacts: 'pat' + (r % 500) + '@example.com pat' + (r % 500) + '@example.com', designers: 'pat' + (r % 500) + '@example.com',
        known: true, lastId: '', lastDate: last || '', lastType: last ? 'Example Framing' : '', lastResult: last ? (r % 4 ? 'Approved' : 'Failed') : '',
        nextDate: pending ? day(-3).slice(0, 10) : ''}});
  }
  // The list's order: newest first (STATE.ageDir 1), a tie in the record order.
  const ordered = list => list.slice().sort((a, b) => a.days - b.days || a.r - b.r).map(x => x.id);
  const queues = {};
  for (const q of Object.keys(permits[0].queues)) queues[q] = ordered(permits.filter(x => x.queues[q]));
  const search = term => { const words = term.toLowerCase().split(/\s+/).filter(Boolean);
    return ordered(permits.filter(x => words.every(w => x.text.includes(w)))); };
  return {all: ordered(permits), queues, search, staff: name => ordered(permits.filter(x => x.staff === name)), n,
    facts: new Map(permits.map(x => [x.id, x.facts]))};
}
// One changed fact (BASELINE_MUTATE): permit 1's last inspection moved 100
// days back, which puts it in Needs Next Inspection.
function mutateInspections(xml){
  const back = new Date(); back.setDate(back.getDate() - 100);
  return xml.replace(/(RecordID="ISD-2025-000001"[^>]*LastInspectionDate=")[^"]*/, '$1' + back.toISOString().slice(0, 10) + 'T09:00:00');
}

// BASELINE_MUTATE=swap (IWF-A, 7.37): permits 1 and 2 exchange their
// contact rows. Every total stays the same, so only the per-permit check
// (issuedChecks companions) can fail the run, which is the point.
function swapContacts(xml){
  return xml.replace(/RecordID="ISD-2025-00000([12])"/g, (m, d) => 'RecordID="ISD-2025-00000' + (d === '1' ? '2' : '1') + '"');
}

function pageHtml(file){
  let html = fs.readFileSync(file, 'utf8');
  const end = html.lastIndexOf('})();');
  return html.slice(0, end) +
    'window.__b={STATE:STATE,PERF:PERF,rows:listRows,passes:0,loads:{}};var bFilter=perfFilter;perfFilter=function(ms){window.__b.passes++;return bFilter(ms);};' +
    'var bSource=perfSource;perfSource=function(id,facts){window.__b.loads[id]=(window.__b.loads[id]||0)+1;return bSource(id,facts);};' +
    html.slice(end);
}

// One companion result per synthetic Site Plan. A missing route would
// benchmark the error banner even in a successful load.
function siteApprovalXml(records){
  if (!records) return fixture('site_approvals.xml');
  const rows = Array.from({length: records}, (_, i) => {
    const n = String(i).padStart(6, '0');
    return '<Details RecordID="LNDUSE-2099-' + n + '" SiteID1="99LUP" SiteID2="00000" SiteID3="' + n + '" Result="none"/>';
  });
  return '<Report xmlns="DashboardSiteApprovals" Name="DashboardSiteApprovals" DashboardSource="database"><Approvals><Details_Collection>' +
    rows.join('') + '</Details_Collection></Approvals></Report>';
}

function bodiesFor(workload, html){
  if (workload === 'certificates' || workload === 'certificates20k') {
    const n = workload === 'certificates' ? SIZES.certificates : SIZES.certificatesMax, xml = 'application/xml';
    return {bodies: {'/': [html, 'text/html'], '/version': ['perf-baseline', 'text/plain'], '/ping': ['ok', 'text/plain'],
      '/ssrs.xml': [scale.mainXml(SIZES.smallMain), xml], '/db/tasks.xml': [scale.tasksXml(SIZES.smallMain), xml],
      '/historic.xml': [fixture('historic_report.xml'), xml], '/landuse.xml': [fixture('land_use_report.xml'), xml],
      '/db/issued.xml': [fixture('issued_report.xml'), xml],
      '/db/certificates.xml': [certificatesXml(n, workload === 'certificates' ? 0 : 3), xml]},
      sizes: {certificates: n, relatedTradesPerPermit: workload === 'certificates' ? 'as in the cases (0 to 3)' : '3 to 6'}};
  }
  const big = workload === 'combined', mainN = big || workload === 'main' ? SIZES.main : SIZES.smallMain;
  const issuedN = big || workload === 'issued' ? SIZES.issued : 0;
  const siteN = big || workload === 'siteplan' ? SIZES.sitePlan : 0;
  const xml = 'application/xml', b = {
    '/': [html, 'text/html'], '/version': ['perf-baseline', 'text/plain'], '/ping': ['ok', 'text/plain'],
    '/ssrs.xml': [scale.mainXml(mainN), xml], '/db/tasks.xml': [scale.tasksXml(mainN), xml],
    '/historic.xml': [fixture('historic_report.xml'), xml],
    '/site_approvals.xml': [siteApprovalXml(siteN), xml],
    '/landuse.xml': [siteN ? landUseXml(siteN, SIZES.siteSubtasks) : fixture('land_use_report.xml'), xml],
    '/db/issued.xml': [issuedN ? scale.issuedXml(issuedN) : fixture('issued_report.xml'), xml],
  };
  if (issuedN) {
    const swap = process.env.BASELINE_MUTATE === 'swap', contacts = scale.issuedContactsXml(issuedN);
    b['/db/issued_contacts.xml'] = [swap ? swapContacts(contacts) : contacts, xml];
    const inspections = scale.issuedInspectionsXml(issuedN);
    b['/db/issued_inspections.xml'] = [process.env.BASELINE_MUTATE && !swap ? mutateInspections(inspections) : inspections, xml];
  }
  return {bodies: b, sizes: {main: mainN, tasks: mainN * 2, issued: issuedN, issuedContacts: issuedN * 3,
    issuedInspectionSummaries: issuedN, completedInspections: issuedN * 2, sitePlanRecords: siteN, sitePlanSubtasks: siteN ? SIZES.siteSubtasks : 0}};
}

// The checks behind each Issued step (IPERF, 7.33). Each reads the page's
// model and rows once, after the timed interval, and throws on any
// difference, naming what differed.
function issuedChecks(p, workload, want){
  const fail = (what, msg) => { throw Error(workload + ': ' + what + ': ' + msg); };
  const sameList = (what, got, ids) => {
    if (got.length !== ids.length) fail(what, 'lists ' + got.length + ', expected ' + ids.length);
    for (let i = 0; i < ids.length; i++) if (got[i] !== ids[i]) fail(what, 'row ' + (i + 1) + ' is ' + got[i] + ', expected ' + ids[i]);
  };
  return {
    // The full ordered list from the rows the filter left shown, how many
    // are drawn, the count line, and three drawn rows (first, middle, last)
    // scrolled into view and read as staff see them.
    async list(what, ids){
      const got = await p.evaluate(rows => {
        // Every row, from the page's own list (listRows; 7.33 keeps rows not
        // drawn outside the page), and the rows actually in the page.
        const shown = window.__b.rows().filter(e => !e.classList.contains('hidden'));
        const drawn = shown.filter(e => !e.classList.contains('rec-capped') && !e.classList.contains('rec-shell'));
        const onPage = Array.from(document.querySelectorAll('#list > .rec'))
          .filter(e => !e.classList.contains('hidden') && !e.classList.contains('rec-capped'));
        const pageIds = onPage.map(e => e.getAttribute('data-record-id'));
        const inView = drawn.length ? [0, drawn.length >> 1, drawn.length - 1].map(i => {
          drawn[i].scrollIntoView({block: 'center'});
          const box = drawn[i].getBoundingClientRect();
          return {at: i, id: drawn[i].getAttribute('data-record-id'), seen: box.height > 0 && box.bottom > 0 && box.top < innerHeight,
            text: (drawn[i].querySelector('.pid') || drawn[i]).textContent.indexOf(drawn[i].getAttribute('data-record-id')) >= 0};
        }) : [];
        window.scrollTo(0, 0);
        return {ids: shown.map(e => e.getAttribute('data-record-id')), drawn: drawn.length, inView, pageIds,
          drawnIds: drawn.map(e => e.getAttribute('data-record-id')),
          count: document.getElementById('countbar').textContent, more: !document.getElementById('listMore').classList.contains('hidden')};
      });
      sameList(what, got.ids, ids);
      const drawn = Math.min(ids.length, ISSUED_RULES.pageRows);
      if (got.drawn !== drawn) fail(what, got.drawn + ' rows drawn, expected ' + drawn);
      sameList(what + ' (on the page)', got.pageIds, got.drawnIds);
      if (got.more !== ids.length > ISSUED_RULES.pageRows) fail(what, 'the "Show More" note is ' + (got.more ? 'shown' : 'missing'));
      if (!got.count.startsWith(ids.length + ' of ')) fail(what, 'the count says "' + got.count + '"');
      for (const v of got.inView) if (!v.seen || !v.text || v.id !== ids[v.at]) fail(what, 'drawn row ' + (v.at + 1) + ' is not readable on screen');
    },
    // Every queue chip's total on the Issued Permits view.
    async queues(){
      const got = await p.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('#queueChips [data-queue-view]'))
        .map(b => [b.getAttribute('data-queue-view'), (b.querySelector('.card-n, .subchip-n') || {}).textContent])));
      for (const [q, ids] of Object.entries(want.queues))
        if (got[q] !== String(ids.length)) fail('queue ' + q, 'its chip says ' + got[q] + ', expected ' + ids.length);
    },
    // The companions on every permit: contacts (professional and record
    // contact) and the application contact, and an inspection summary each.
    async companions(){
      const got = await p.evaluate(() => { const out = {issued: 0, contacts: 0, designers: 0, summaries: 0, missing: 0};
        window.__b.STATE.permits.forEach(x => { if (!x.has_isd) return; out.issued++;
          out.contacts += Object.keys(x.contacts).length; out.designers += Object.keys(x.designers).length;
          if (x.isd_item && x.isd_item.insp && x.isd_item.insp.known) out.summaries++; else out.missing++; });
        out.reportMissing = (window.__b.STATE.reports.issuedInspections || {}).missingPermits || 0;
        return out; });
      const exp = {issued: want.n, contacts: 2 * want.n, designers: want.n, summaries: want.n, missing: 0, reportMissing: 0};
      for (const k of Object.keys(exp)) if (got[k] !== exp[k]) fail('companions', k + ' is ' + got[k] + ', expected ' + exp[k]);
      // IWF-A (7.37): totals cannot see two permits exchanging their rows.
      // Each permit's own facts, read by the same function the unit tests
      // use (tools/issued_ownership.cjs), outside the timed interval.
      const facts = await p.evaluate(src => (0, eval)('(' + src + ')')(window.__b.STATE.permits), ownership.pageFacts.toString());
      const wrong = ownership.ownershipDiff(want.facts, facts);
      if (wrong.length) fail('companions', wrong.length + ' facts on the wrong permit, first ' + wrong.slice(0, 3).map(d => d.id + ' ' + d.field + ' is "' + d.got + '", expected "' + d.want + '"').join('; '));
    },
    // The exact staff filter: tick one name, read the list, untick it.
    async staff(name, ids){
      const pass = async checked => { const b = await p.evaluate(() => window.__b.passes);
        const found = await p.evaluate(([name, checked]) => { const box = Array.from(document.querySelectorAll('.f-rev')).find(e => e.value === name);
          if (!box) return false; box.checked = checked; box.dispatchEvent(new Event('change', {bubbles: true})); return true; }, [name, checked]);
        if (!found) fail('staff filter', 'no "' + name + '" choice');
        await p.waitForFunction(b => window.__b.passes > b, b); };
      await pass(true);
      await this.list('staff ' + name, ids);
      await pass(false);
    }
  };
}

async function runOnce(browser, origin, workload, sizes){
  const context = await browser.newContext({viewport: {width: 1600, height: 900}});
  const p = await context.newPage(), errors = [], ms = {}, facts = {};
  p.setDefaultTimeout(+(process.env.BASELINE_STEP_TIMEOUT || 900000));
  p.on('pageerror', e => errors.push(e.message));
  p.on('crash', () => errors.push('page crashed'));
  const cdp = await context.newCDPSession(p);
  const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  // Each step's main-thread split (script, style, layout) from the browser's
  // own counters, and, where a first row is named, when it was usable: drawn,
  // shown and the expected record (polled each frame, so it is within one
  // frame of the truth).
  await cdp.send('Performance.enable');
  const counters = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  facts.steps = {};
  // Requests the page made in each step (and in all), counted outside the
  // timing. BASELINE_MUTATIONS=1 also counts the list's DOM mutations per
  // step with a MutationObserver; that adds work inside the timed interval,
  // so it is for a separate counting run, never for timings.
  // The paths, not only the count, so a difference between builds can be
  // explained (a request is a page asking the server; paths are synthetic).
  let requests = 0; const paths = []; p.on('request', q => { requests++; paths.push(new URL(q.url()).pathname); });
  if (process.env.BASELINE_MUTATIONS) await p.addInitScript(() => {
    window.__mutations = 0;
    new MutationObserver(list => { window.__mutations += list.length; }).observe(document, {subtree: true, childList: true, attributes: true});
  });
  // A refresh keeps the earlier rows on screen until the new answer is
  // drawn (fresh): its first row counts only once it is a new element.
  const lap = async (name, run, firstId, fresh) => {
    if (process.env.BASELINE_TRACE) console.log('step ' + workload + ' ' + name);
    const before = await counters(), requestsBefore = requests;
    const mutationsBefore = process.env.BASELINE_MUTATIONS ? await p.evaluate(() => window.__mutations) : 0;
    const s = performance.now();
    if (firstId) await p.evaluate(([id, fresh]) => {
      const selector = '#list > .rec:not(.hidden):not(.rec-capped)';
      const old = fresh && document.querySelector(selector);
      const passes = window.__b.passes;
      const started = performance.now();
      // Stop watching when the step settles. An incorrect first row must
      // fail the run instead of leaving an unresolved promise forever.
      const watch = window.__b.first = {ms: null};
      function sample(){
        const row = document.querySelector(selector);
        if (window.__b.passes > passes && row && row !== old && row.getAttribute('data-record-id') === id &&
            !row.classList.contains('rec-shell') && row.getBoundingClientRect().height > 0)
          watch.ms = performance.now() - started;
        else watch.frame = requestAnimationFrame(sample);
      }
      sample();
    }, [firstId, !!fresh]);
    await run(); await settle();
    ms[name] = Math.round(performance.now() - s);
    if (firstId) {
      const elapsed = await p.evaluate(() => {
        const watch = window.__b.first;
        cancelAnimationFrame(watch.frame);
        delete window.__b.first;
        return watch.ms;
      });
      if (elapsed === null) throw Error(name + ': expected first drawn row ' + firstId + ' before the step settled');
      ms[name + '_first_row'] = Math.round(elapsed);
    }
    const after = await counters(), d = k => Math.round(((after[k] || 0) - (before[k] || 0)) * 1000);
    facts.steps[name] = {script_ms: d('ScriptDuration'), style_ms: d('RecalcStyleDuration'), layout_ms: d('LayoutDuration'), task_ms: d('TaskDuration'),
      requests: requests - requestsBefore, request_paths: paths.slice(requestsBefore)};
    if (process.env.BASELINE_MUTATIONS) facts.steps[name].mutations = (await p.evaluate(() => window.__mutations)) - mutationsBefore;
  };
  const heap = async name => {
    await cdp.send('HeapProfiler.collectGarbage');
    facts[name] = Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6);
  };
  // IPERF (7.33): the V8 heap leaves out what the page's DOM holds (a parsed
  // XML document's attribute strings live there), so the renderer's whole
  // proportional memory is reported beside it where the system tells it.
  const renderer = async name => { await cdp.send('HeapProfiler.collectGarbage'); facts[name] = rendererMb(); };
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
  const shown = () => p.evaluate(() => window.__b.rows().filter(e => !e.classList.contains('hidden')).length);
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
      const want = issuedExpect(sizes.issued, new Date());
      const check = issuedChecks(p, workload, want);
      await lap('issued_open', async () => { await view('issued'); await ok(['issued', 'issuedContacts', 'issuedInspections']); }, want.all[0]);
      await expect('Issued Permits', sizes.issued);
      await check.list('Issued Permits', want.all);
      await check.queues();
      await check.companions();
      await lap('issued_filter', async () => { await queue('view:nextinsp');
        await p.waitForFunction(() => document.querySelector('input[name=rt][value=nextinsp]').checked); }, want.queues.nextinsp[0]);
      await check.list('Needs Next Inspection', want.queues.nextinsp);
      await lap('issued_view_switch', async () => { await queue('all');
        await p.waitForFunction(() => document.querySelector('input[name=rt][value=issued]').checked); }, want.all[0]);
      await check.list('Issued Permits again', want.all);
      await lap('issued_search', () => search('Example Inspector 7'), want.search('Example Inspector 7')[0]);
      await check.list('search "Example Inspector 7"', want.search('Example Inspector 7'));
      await lap('issued_search_clear', () => search(''), want.all[0]);
      await check.list('search cleared', want.all);
      // Untimed: a deep match, no match, and the exact staff filter.
      for (const term of ['Synthetic issued permit 49999', 'zz9 no such permit']) {
        await search(term); await settle(); await check.list('search "' + term + '"', want.search(term));
      }
      await search(''); await settle();
      await check.staff('Example Inspector 7', want.staff('Example Inspector 7'));
      await lap('issued_refresh_one', () => refreshOne('issuedInspections'), want.all[0], true);
      await check.list('after refreshing the inspections', want.all);
      await check.queues();
      await check.companions();
      await lap('issued_refresh_all', () => refreshAll(['issued', 'issuedContacts', 'issuedInspections']), want.all[0], true);
      await expect('Issued Permits after refresh', sizes.issued);
      await check.list('after refreshing everything', want.all);
      await check.queues();
      await check.companions();
    }
    if (workload === 'certificates' || workload === 'certificates20k') {
      const groupFilter = async () => { const b = await p.evaluate(() => window.__b.passes);
        await p.locator('label.card[data-cat]:not(.card-empty):visible').first().click(); await p.waitForFunction(b => window.__b.passes > b, b); };
      // Pairs: the first time in a fresh browser (cold), then again (warm).
      for (const pass of ['cold', 'warm']) {
        if (pass === 'warm') await view('plan');
        await lap('co_open_' + pass, async () => { await view('co'); await ok(['certificates']); });
        await expect('Certificate of Occupancy (' + pass + ')', sizes.certificates);
        if (pass === 'cold') facts.co_dom_nodes = await p.evaluate(() => document.getElementsByTagName('*').length);
        await lap('co_search_' + pass, () => search('2099-01234'));
        await lap('co_search_clear_' + pass, () => search(''));
        await lap('co_filter_' + pass, groupFilter);
        await groupFilter();
        await lap('co_refresh_' + pass, () => refreshOne('certificates'));
        await expect('Certificate of Occupancy after refresh (' + pass + ')', sizes.certificates);
      }
    }
    if (workload === 'siteplan' || workload === 'combined') {
      await lap('siteplan_open', async () => { await section('lu'); await ok(['landuse']);
        if (await p.evaluate(() => 'siteApprovals' in window.__b.STATE.reports)) await ok(['siteApprovals']); });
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
    await renderer('renderer_end_mb');
    facts.dom_nodes = await p.evaluate(() => document.getElementsByTagName('*').length);
    facts.parse_ms = await p.evaluate(() => Object.fromEntries(Object.entries(window.__b.PERF.sources)
      .map(([k, v]) => [k, Math.round(v.parseMs || 0)])));
    facts.render_ms = await p.evaluate(() => Math.round(window.__b.PERF.renderMs || 0));
    // 7.11 (plan R4): the last redraw's steps, so a slower redraw shows where.
    facts.render_phases = await p.evaluate(() => Object.fromEntries(Object.entries(window.__b.PERF.phases || {})
      .map(([k, v]) => [k, Math.round(v)])));
    facts.requests = requests;
    if (errors.length) throw Error(workload + ': ' + errors.join('; '));
    return {ms, facts};
  } finally { await context.close(); }
}

// The renderers' proportional set size in MB (Linux /proc only; null
// elsewhere): what the page really holds, DOM and V8 together.
function rendererMb(){
  if (process.platform !== 'linux') return null;
  let kb = 0, any = false;
  for (const pid of fs.readdirSync('/proc').filter(n => /^\d+$/.test(n))) {
    try {
      if (!/--type=renderer/.test(fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8'))) continue;
      if (_browserPid && !descends(pid)) continue;
      const m = /^Pss:\s+(\d+) kB/m.exec(fs.readFileSync('/proc/' + pid + '/smaps_rollup', 'utf8'));
      if (m) { kb += +m[1]; any = true; }
    } catch (e) { /* the process ended */ }
  }
  return any ? Math.round(kb / 1024) : null;
}
let _browserPid = null;
// The headless shell this run launched: the newest chrome process whose
// parent is this Node process.
function browserPid(){
  if (process.platform !== 'linux') return null;
  const mine = fs.readdirSync('/proc').filter(n => /^\d+$/.test(n)).filter(pid => {
    try { return +/^PPid:\s+(\d+)/m.exec(fs.readFileSync('/proc/' + pid + '/status', 'utf8'))[1] === process.pid; } catch (e) { return false; }
  });
  return mine.length ? Math.max.apply(null, mine.map(Number)) : null;
}
function descends(pid){
  for (let cur = pid, i = 0; cur && cur !== '1' && i < 20; i++) {
    if (+cur === _browserPid) return true;
    try { cur = /^PPid:\s+(\d+)/m.exec(fs.readFileSync('/proc/' + cur + '/status', 'utf8'))[1]; } catch (e) { return false; }
  }
  return false;
}

const median = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const p95 = xs => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]; };

function benchmarkVersion(env){
  if (env.BASELINE_HTML) return env.BASELINE_VERSION || 'external';
  return (fs.readFileSync(path.join(root, 'serve_dashboard.py'), 'utf8').match(/^VERSION = "([^"]+)"/m) || [])[1];
}

async function main(){
  // Loaded here so the generators can be tested without a browser.
  const {chromium} = require('playwright');
  const {launchOffline} = require('./offline_browser.cjs');
  const runs = +(process.env.BASELINE_RUNS || 5);
  const known = ['main', 'issued', 'siteplan', 'combined', 'certificates', 'certificates20k'];
  const picked = process.argv.slice(2).length ? process.argv.slice(2) : known;
  for (const w of picked) if (!known.includes(w)) throw Error('Unknown workload ' + w);
  const htmlFile = process.env.BASELINE_HTML || path.join(root, 'Permit_Review_Dashboard.html');
  const browser = await launchOffline(chromium);
  _browserPid = browserPid();
  const version = benchmarkVersion(process.env);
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
          console.log(JSON.stringify({workload, run: i + 1, ms: one.ms, heap: [one.facts.heap_after_load_mb, one.facts.heap_end_mb], renderer_mb: one.facts.renderer_end_mb}));
        }
      } finally { server.close(); }
      const keys = Object.keys(all[0].ms).concat(['heap_after_load_mb', 'heap_end_mb', 'renderer_end_mb', 'render_ms', 'dom_nodes', 'requests'],
        'co_dom_nodes' in all[0].facts ? ['co_dom_nodes'] : []);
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
module.exports = {benchmarkVersion, landUseXml, certificatesXml, bodiesFor, median, p95, dump, issuedExpect, swapContacts};
