"use strict";
// 6.89: automated performance regression checks. The work over a source's
// rows must grow in step with the rows: parsing the main report, merging the
// issued-permit summary and its inspection companion, and sorting permits
// into the six queues. A rule that compares every permit with every other
// (16 times the work for 4 times the data) fails here, in CI, instead of on a
// staff computer. Machine speed cancels out: the same process times both
// sizes. Synthetic data only. tools/scale_audit.cjs remains the full browser
// check at real sizes (manual).
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

const LIMIT = 8;      // 4x the rows may take at most 8x the time (quadratic: ~16x)
const NOW = new Date(2026, 11, 9, 15, 0);

// The fastest of at least three runs and MEASURE_MS of running. Node compiles a
// busy loop beside it while it runs, up to 30 times slower until then. Three
// short runs could all end before that on a loaded computer: then the small
// size looked slow, the ratio small, and quadratic work passed (Windows,
// December 23, 2026). Long runs are measured as before.
const MEASURE_MS = 400;
function bestOf(fn) {
  let best = Infinity;
  const begun = process.hrtime.bigint(), due = () => Number(process.hrtime.bigint() - begun) / 1e6 < MEASURE_MS;
  for (let i = 0; i < 3 || due(); i++) {
    const started = process.hrtime.bigint();
    fn();
    best = Math.min(best, Number(process.hrtime.bigint() - started) / 1e6);
  }
  return best;
}

function assertLinear(name, build, run, small) {
  const a = build(small), b = build(small * 4);
  run(a);                                   // warm the code paths
  // The large size first: the code is compiled by the time the small one is timed.
  const tb = bestOf(() => run(b)), ta = bestOf(() => run(a));
  assert.ok(tb / Math.max(ta, 0.01) < LIMIT,
    name + ': ' + small + ' rows took ' + ta.toFixed(1) + ' ms, ' + small * 4 + ' rows ' + tb.toFixed(1) + ' ms');
}

const PLAN = ['', 'Assigned for Review', 'Additional Info Required', 'Approved', 'Under Review'];
function mainXml(n) {
  let rows = '';
  for (let i = 0; i < n; i++) {
    rows += '<Details RECORD_ID="BLD-2099-' + String(i).padStart(6, '0') + '" ADDR_LINE="' + (100 + i) +
      ' Example St" DESCRIPTION="Synthetic alteration" Intake_STATUS_DATE="2026-10-01" PlanReview_STATUS="' +
      PLAN[i % PLAN.length] + '" PlanReview_ACTION_BY_NAME_FML="Test Reviewer ' + (i % 10) +
      '" PlanReview_STATUS_DATE="2026-11-0' + (1 + i % 9) + '" ZoningReview_STATUS="' + PLAN[(i + 2) % PLAN.length] + '" />';
  }
  return '<Report xmlns="Permit_Active_Workflow"><Details_Collection>' + rows + '</Details_Collection></Report>';
}

function issuedXml(n) {
  let issued = '', insp = '';
  for (let i = 0; i < n; i++) {
    const id = 'BLD-2099-' + String(i).padStart(6, '0');
    const month = 1 + i % 12, day = 1 + i % 27;
    issued += '<Details RecordID="' + id + '" IssuedDate="2025-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0') +
      'T08:00:00" Status="Issued" RecordGroup="Permitting" RecordType="Building" Address="' + i + ' EXAMPLE ST" />';
    insp += '<Details RecordID="' + id + '" InspectionsDone="' + (i % 4) + '" InspectionsPending="' + (i % 3 === 0 ? 1 : 0) +
      '" LastInspectionDate="2026-0' + (1 + i % 9) + '-10T10:00:00" LastInspectionResult="' + (i % 5 ? 'Approved' : 'Failed') + '" />';
  }
  return {
    issued: '<Report xmlns="DashboardIssuedPermits" Name="DashboardIssuedPermits"><Issued><Details_Collection>' + issued +
      '</Details_Collection></Issued></Report>',
    inspections: '<Report xmlns="DashboardIssuedInspections" Name="DashboardIssuedInspections"><Inspections><Details_Collection>' + insp +
      '</Details_Collection></Inspections></Report>'
  };
}

test('main report ingest and categories grow linearly', () => {
  const D = load();
  assertLinear('main report', mainXml, xml => {
    const r = D.parseReportXml(xml, 'The report');
    for (const p of r.permits.values()) D.permitCategories(p);
  }, 1500);
});

test('issued summary, its inspection companion and the six queues grow linearly', () => {
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; }}});
  D.STATE.today = NOW;
  const queues = ['needinsp', 'nextinsp', 'failinsp', 'expiring', 'renewal', 'expired'];
  assertLinear('issued queues', issuedXml, xml => {
    const permits = new Map();
    D.mergeIssuedRows(permits, D.parseIssuedXml(xml.issued));
    D.mergeIssuedInspectionRows(permits, D.parseIssuedInspectionsXml(xml.inspections));
    const list = Array.from(permits.values());
    let listed = 0;
    for (const q of queues) listed += Array.from(D.selectRecords(q, list, NOW)).length;
    assert.ok(listed > 0);
  }, 1500);
});

test('the check itself catches work that grows with the square of the rows', () => {
  // Every row searched for in all the rows, by the engine's own indexOf. A loop
  // written here ran at the speed of whichever compiled form Node had chosen:
  // the two sizes measured about 11 times apart instead of 16, and once under 8
  // on Windows (December 23, 2026), which failed this test without a fault.
  // indexOf is compiled before Node starts: 12 to 60 times apart in 200 runs.
  // That is far above the limit, so the limit itself is held here.
  assert.ok(LIMIT <= 8, 'the limit must stay at half of what quadratic work measures');
  const quadratic = rows => { let n = 0; for (const a of rows) n += rows.indexOf(a + '!'); return n; };
  const build = n => Array.from({length: n}, (_, i) => 'row ' + i);
  assert.throws(() => assertLinear('quadratic', build, quadratic, 800), /800 rows took/);
});

test('building searchable list shells scales with the number of permits', () => {
  const D = load();
  D.STATE.today = NOW;
  assertLinear('searchable rows', n => Array.from(D.parseReportXml(mainXml(n), 'Synthetic').permits.values()), permits => {
    const html = permits.map(p => D.renderRecordPlaceholder(p)).join('');
    assert.equal((html.match(/class="rec rec-shell"/g) || []).length, permits.length);
    assert.doesNotMatch(html, /details-btn|class="tracks"/);
  }, 1500);
});

test('Database XML with trailing whitespace is scanned in linear time', () => {
  const D = load();
  assertLinear('trailing spaces', n => '<Report xmlns="Synthetic"/>' + ' '.repeat(n), xml => {
    assert.equal(D.scanSourceRows(xml, 'Synthetic').rows.length, 0);
  }, 4000);
});

// TRIAL-93-L: Site Plan's answer (ten tasks a record) read and merged, then
// change tracking over every record for four sources.
function sitePlanXml(n) {
  let rows = '';
  for (let i = 0; i < n; i++) {
    rows += '<Details Det_RecordId="LNDUSE-2099-' + String(Math.floor(i / 10)).padStart(6, '0') + '" Det_Task="Example Agency ' + i % 10 +
      '" Det_ParentTask="LM Agency Verification" Det_TaskStatus="In Review" Det_IsActive="Y" Det_IsComplete="N" Det_AssignedTo="Test Reviewer ' + i % 7 +
      '" Det_DateStatus="2026-11-0' + (1 + i % 9) + 'T00:00:00" Det_ApplicantName="Pat Example" Det_ApplicantEmail="pat@example.com" />';
  }
  return '<Report xmlns="Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks"><TaskTablix><Details_Collection>' + rows + '</Details_Collection></TaskTablix></Report>';
}
test('Site Plan reading, merging and change tracking grow linearly', () => {
  const D = load();
  D.STATE.today = NOW;
  D.WORK.person = 'Test Reviewer 3';
  const at = new Date(Date.now() - 60000), meta = {ok: true, source: 'server', at, schema: 1};
  assertLinear('Site Plan', sitePlanXml, xml => {
    const permits = new Map(), rows = D.scanLandUseRows(xml, 'Synthetic');
    assert.ok(rows, 'read by the scanner');
    D.mergeLandUseRows(permits, rows);
    D.STATE.permits = Array.from(permits.values());
    D.STATE.reports = {main: meta, historic: meta, tasks: meta, landuse: meta};
    D.WORK.sources = Object.create(null);
    D.observeWork();
    assert.ok(Object.keys(D.WORK.sources.landuse.items).length > 0);
  }, 1500);
});
