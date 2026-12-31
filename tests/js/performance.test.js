"use strict";
// 6.89: automated performance regression checks. The work over a source's
// rows must grow in step with the rows: parsing the main report, merging the
// issued-permit summary and its inspection companion, and sorting permits
// into the six queues. A rule that compares every permit with every other
// (16 times the work for 4 times the data) fails here, in CI, instead of on a
// staff computer. Machine speed cancels out: the same process times both
// sizes. Synthetic data only. tools/scale_audit.cjs remains the full browser
// check at real sizes (manual).
// TRIAL-88: the last test counts the same work instead of timing it. At these
// sizes a small quadratic step hides behind the linear work beside it (it was
// caught in 4 of 8 timed runs); its count cannot, on any computer.
const test = require('node:test');
const assert = require('node:assert/strict');
const inspector = require('node:inspector');
const v8 = require('node:v8');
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

const WORK = {};        // name -> () => {D, build, run}: the work both kinds of check do
function timed(name) { const w = WORK[name](); assertLinear(name, w.build, w.run, 1500); }

WORK['main report'] = () => {
  const D = load();
  return {D, build: mainXml, run: xml => {
    const r = D.parseReportXml(xml, 'The report');
    for (const p of r.permits.values()) D.permitCategories(p);
  }};
};
test('main report ingest and categories grow linearly', () => timed('main report'));

WORK['issued queues'] = () => {
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; }}});
  D.STATE.today = NOW;
  const queues = ['needinsp', 'nextinsp', 'failinsp', 'expiring', 'renewal', 'expired'];
  return {D, build: issuedXml, run: xml => {
    const permits = new Map();
    D.mergeIssuedRows(permits, D.parseIssuedXml(xml.issued));
    D.mergeIssuedInspectionRows(permits, D.parseIssuedInspectionsXml(xml.inspections));
    const list = Array.from(permits.values());
    let listed = 0;
    for (const q of queues) listed += Array.from(D.selectRecords(q, list, NOW)).length;
    assert.ok(listed > 0);
  }};
};
test('issued summary, its inspection companion and the six queues grow linearly', () => timed('issued queues'));

// PI9: the Action Center's findings, rows and counts over the whole of Online Permits.
WORK['Action Center'] = () => {
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: 'plan'}; }}});
  D.STATE.today = NOW;
  D.STATE.onlineBlocked = false;
  const at = new Date(), live = {ok: true, loading: false, requested: true, at, source: 'server', freshness: 'live'};
  D.STATE.reports = {main: live, issuance: live, intake: live};
  const build = n => {
    let rows = '';
    for (let i = 0; i < n; i++) rows += '<Details RecordID="BLDRES-2099-' + String(i).padStart(6, '0') + '" ProcessId="1" StepId="7" Task="Permit Issuance" Active="Y" Complete="N"' +
      ' RecordGroup="Permitting" RecordType="Building" RecordStatus="In Process" StatusDate="2026-12-01T00:00:00" TotalFee="100" TotalPaid="100" FeeItems="1" FeeNew="0" FeeNewAmount="0"' +
      ' OtherOpenCount="0" OtherOpen="" BuildingCount="0" BuildingNotIssued="" ProfCount="' + (i % 3 ? 1 : 0) + '" Balance="' + (i % 4 ? 0 : 25) + '" Holds="' + (i % 5 ? 0 : 1) + '" AssignedTo="Test Staff ' + (i % 9) + '" />';
    return '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance"><Issuance><Details_Collection>' + rows + '</Details_Collection></Issuance></Report>';
  };
  return {D, build, run: xml => {
    const permits = new Map();
    D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml));
    const list = Array.from(permits.values());
    D.STATE.byId = permits; D.STATE.permits = list;
    D.STATE.tasks = new Map(list.map(p => [p.record_id, Object.fromEntries(Object.keys(D.REVIEW_TRACKS).map(t => [t, D.reviewTasks(p, t)]))]));
    D.STATE.taskCacheDay = NOW.getTime();
    const found = D.snapshotFindings(list, D.intelContext(at, D.STATE.reports));
    assert.equal(D.actionRows(found, {scope: 'all', sort: 'urgency'}).rows.length, list.length);
  }};
};
test('Action Center findings, rows and counts grow linearly', () => timed('Action Center'));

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

WORK['searchable rows'] = () => {
  const D = load();
  D.STATE.today = NOW;
  return {D, build: n => Array.from(D.parseReportXml(mainXml(n), 'Synthetic').permits.values()), run: permits => {
    const html = permits.map(p => D.renderRecordPlaceholder(p)).join('');
    assert.equal((html.match(/class="rec rec-shell"/g) || []).length, permits.length);
    assert.doesNotMatch(html, /details-btn|class="tracks"/);
  }};
};
test('building searchable list shells scales with the number of permits', () => timed('searchable rows'));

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
WORK['Site Plan'] = () => {
  const D = load();
  D.STATE.today = NOW;
  D.WORK.person = 'Test Reviewer 3';
  const at = new Date(Date.now() - 60000), meta = {ok: true, source: 'server', at, schema: 1};
  return {D, build: sitePlanXml, run: xml => {
    const permits = new Map(), rows = D.scanLandUseRows(xml, 'Synthetic');
    assert.ok(rows, 'read by the scanner');
    D.mergeLandUseRows(permits, rows);
    D.STATE.permits = Array.from(permits.values());
    D.STATE.reports = {main: meta, historic: meta, tasks: meta, landuse: meta};
    D.WORK.sources = Object.create(null);
    D.observeWork();
    assert.ok(Object.keys(D.WORK.sources.landuse.items).length > 0);
  }};
};
test('Site Plan reading, merging and change tracking grow linearly', () => timed('Site Plan'));

// How often every block of the page's code runs, from the engine's own counts,
// and how many items its array searches and copies pass over (they run no
// block). The same on every computer, busy or not. Not counted, because the
// engine does it alone: Object.keys, new Set or Map, join, sort's own moves,
// Array.from, JSON.stringify and a string's indexOf. Those are left to the
// timed tests above.
const SCANS = ['indexOf', 'lastIndexOf', 'includes', 'slice', 'concat', 'splice', 'shift', 'unshift'];
// Counting starts before make() loads the page: code compiled earlier is
// counted by whole function only, and a loop inside one is never seen.
function counting(make, use) {
  const session = new inspector.Session();
  const post = (method, params) => { let got; session.post(method, params, (err, r) => { if (err) throw err; got = r; }); return got; };
  session.connect();
  post('Profiler.enable');
  post('Profiler.startPreciseCoverage', {callCount: true, detailed: true});
  try { return use(make(), () => post('Profiler.takePreciseCoverage').result); } finally {
    post('Profiler.stopPreciseCoverage');
    session.disconnect();
  }
}
function counts(D, take, work) {
  const out = new Map(), lists = [Array.prototype, Object.getPrototypeOf(D.REVIEW_TYPES)], own = [];
  take();                                 // from zero
  for (const list of lists) for (const name of SCANS) {
    const real = list[name];
    own.push(() => { list[name] = real; });
    list[name] = function () { out.set('Array ' + name, (out.get('Array ' + name) || 0) + this.length); return real.apply(this, arguments); };
  }
  try { work(); } finally { own.forEach(restore => restore()); }
  let blocks = false;
  for (const script of take()) {
    if (!script.url.startsWith('Permit_Review_Dashboard.html')) continue;
    for (const f of script.functions) {
      blocks = blocks || f.isBlockCoverage;
      f.ranges.forEach((range, i) => {
        const key = (f.functionName || 'a function') + ' at ' + range.startOffset + (i ? '-' + range.endOffset : '');
        out.set(key, (out.get(key) || 0) + range.count);
      });
    }
  }
  return {out, blocks};
}

// What ran more than LIMIT times as often for four times the rows.
const SMALL = 150;
function steep(make) {
  return counting(make, (w, take) => {
    const at = n => {
      const input = w.build(n), got = counts(w.D, take, () => w.run(input));
      assert.ok(got.blocks, 'the engine counted blocks, not whole functions only');
      return got.out;
    };
    w.run(w.build(20));                   // once-only work first (caches, lists)
    const few = at(SMALL), many = at(SMALL * 4), out = [];
    assert.ok(many.size > 20, 'the engine counted the page\'s code');
    many.forEach((n, key) => { if (n > SMALL * 4 * LIMIT && n / Math.max(few.get(key) || 0, 1) >= LIMIT) out.push(key + ': ' + (few.get(key) || 0) + ' then ' + n); });
    return out;
  });
}

// The last test of this file on purpose: calls that Node's optimizing compilers
// have folded into their caller are not counted, so they are switched off from
// here on, before the page's code is loaded again. So is the compilation cache:
// it would hand back the code the tests above compiled, with no block counts.
test('no step of the same work runs with the square of the rows, by count', () => {
  for (const flag of ['--no-opt', '--no-maglev', '--no-sparkplug', '--no-compilation-cache']) v8.setFlagsFromString(flag);
  for (const name of Object.keys(WORK)) assert.deepEqual(steep(WORK[name]), [], name);
  // The count itself: a plain loop over the earlier rows, a search that calls
  // back for each, and one the engine does alone, planted in the page's own
  // merge of the main report.
  for (const [plant, says] of [['for (var i = 0; i < seen.length; i++) if (seen[i] === row) break; seen.push(row);', /^mergeRow at \d+-\d+: \d+ then \d+$/m],
    ['seen.some(function(x){ return x === row; }); seen.push(row);', /: \d+ then \d+/],
    ['seen.indexOf(row); seen.push(row);', /^Array indexOf/]]) {
    const planted = () => {
      const D = load({}, 'var seen = [], realMerge = mergeRow; mergeRow = function(p, row){ ' + plant + ' return realMerge.apply(this, arguments); };');
      return {D, build: mainXml, run: xml => { D.parseReportXml(xml, 'The report'); }};
    };
    assert.match(steep(planted).join('\n'), says);
  }
});
