"use strict";
// 6.57: Report A Problem. The email draft holds what the person typed, where
// they were, the Support Details lines, where recent page errors happened and
// the connection checks, and never record data or raw error text.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

function D() { return load(); }

test('browser line names the browser and major version only', () => {
  const d = D();
  const edge = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.4370.61';
  assert.equal(d.browserLine(edge), 'Edge 158');
  assert.equal(d.browserLine('Mozilla/5.0 (X11) Chrome/131.0.1 Safari/537.36'), 'Chrome 131');
  assert.equal(d.browserLine('Mozilla/5.0 Firefox/130.0'), 'Firefox 130');
  assert.equal(d.browserLine(''), 'Other browser');
});

test('connection checks become plain short lines', () => {
  const d = D();
  assert.deepEqual([...d.diagnosticsLines(null)], ['Connection checks: not run']);
  assert.deepEqual([...d.diagnosticsLines({error: 'HTTP 403'})], ['Connection checks: could not run (HTTP 403)']);
  const lines = d.diagnosticsLines({result: 'fail', checks: [
    {check: 'ssrs', status: 'fail', message: 'Ask support.\r\nline two\u0000' + 'x'.repeat(400)},
    {check: 'python', status: 'pass', message: 'ok'}]});
  assert.equal(lines[0], 'Connection checks: fail (for this page: something the dashboard needs failed)');
  assert.match(lines[1], /^- ssrs: fail\. Ask support\.  line two /);
  assert.ok(lines[1].length < 340);
  assert.ok(!/[\r\n\u0000]/.test(lines[1]));
  assert.equal(lines[2], '- python: pass. ok');
});

test('the Inspections state is one information line, never a check', () => {
  const d = D();
  const off = d.diagnosticsLines({result: 'pass', checks: [], arrivals: {route_source: 'not_verified', times: 'off',
    model_available: false, model_category: 'not_configured'}});
  assert.deepEqual([...off], ['Connection checks: pass (for this page: everything checked works)',
    '- inspections (information): routes off; no read since the app started; times off (route order only); model not available (not_configured)']);
  const on = d.diagnosticsLines({result: 'pass', checks: [], arrivals: {route_source: 'synthetic', times: 'on', model_available: true, model_origin: 'last_good',
    model_version: 'v10', model_short_hash: '53cae4f454ec', calibrated_through: '2026-11-30', model_stale: true}});
  assert.equal(on[1], '- inspections (information): routes a synthetic test file; no read since the app started; times on; model v10 (53cae4f454ec), calibrated through 2026-11-30, from the saved copy on this computer, not recalibrated recently');
});

test('the Inspections line says how the latest live route read went (6.70)', () => {
  const d = D();
  const line = function(a){ return d.diagnosticsLines({result: 'pass', checks: [], arrivals: a})[1]; };
  assert.equal(line({route_source: 'live', route_read: 'ok', route_stops: 83, route_read_minutes_ago: 4, times: 'off',
    model_available: true, model_origin: 'shared', model_version: 'v11', model_short_hash: 'abc123', calibrated_through: '2026-12-01', model_stale: false}),
    '- inspections (information): routes live from Accela; last read ok, 83 stops, 4 min ago; times off (route order only); model v11 (abc123), calibrated through 2026-12-01, from the shared folder');
  assert.equal(line({route_source: 'live', route_read: 'unavailable', route_stops: null, route_read_minutes_ago: 0, model_available: false, model_category: 'not_configured'}),
    '- inspections (information): routes live from Accela; last read failed (unavailable), 0 min ago; times unknown; model not available (not_configured)');
  assert.equal(line({route_source: 'live', route_read: 'ok', route_stops: 83, route_read_minutes_ago: 1, route_legs: {geocode: 70, street: 8, none: 1},
    times: 'on', model_available: false, model_category: 'x'}),
    '- inspections (information): routes live from Accela; last read ok, 83 stops, 1 min ago; distance 70 geocoded, 8 by house number, 1 unknown; times on; model not available (x)');
  assert.equal(line({route_source: 'live', route_read: 'ok', route_stops: 83, route_read_minutes_ago: 1, route_legs: {coords: 75, geocode: 0, street: 3, none: 1},
    times: 'on', model_available: false, model_category: 'x'}),
    '- inspections (information): routes live from Accela; last read ok, 83 stops, 1 min ago; distance 75 by Accela coordinates, 0 geocoded, 3 by house number, 1 unknown; times on; model not available (x)');
  // 6.80: whether today's read also read the entered results (live progress).
  assert.equal(line({route_source: 'live', route_read: 'ok', route_stops: 83, route_read_minutes_ago: 1, route_progress: 'read',
    times: 'on', model_available: false, model_category: 'x'}),
    '- inspections (information): routes live from Accela; last read ok, 83 stops, 1 min ago, results read; times on; model not available (x)');
  assert.equal(line({route_source: 'live', route_read: 'ok', route_stops: 83, route_read_minutes_ago: 1, route_progress: 'unavailable',
    times: 'on', model_available: false, model_category: 'x'}),
    '- inspections (information): routes live from Accela; last read ok, 83 stops, 1 min ago, results unavailable; times on; model not available (x)');
  // Only whole, non-negative counts are printed.
  assert.equal(line({route_source: 'live', route_read: 'ok', route_stops: '9; drop', route_read_minutes_ago: -1, times: 'on', model_available: false, model_category: 'x'}),
    '- inspections (information): routes live from Accela; last read ok; times on; model not available (x)');
});

test('the report holds every part, in order', () => {
  const d = D();
  const at = new Date('2026-12-12T15:00:00Z');
  const text = d.problemReportText({
    what: '  The list stays empty after Refresh  ', where: 'Building Code Review > Building Code (plan)', at,
    browser: 'Edge 158', screen: '1366x900', summary: ['Permit Review Dashboard', 'Server version: 6.57'],
    errors: [{at, where: 'TypeError in renderAll < apply'}], checks: {result: 'pass', checks: []}});
  const order = ['What happened:', 'The list stays empty after Refresh', 'Where: Building Code Review > Building Code (plan)',
    'When: 2026-12-12T15:00:00.000Z', 'Browser: Edge 158, window 1366x900', 'Server version: 6.57',
    'Recent page errors:', '- 2026-12-12T15:00:00.000Z TypeError in renderAll < apply', 'Connection checks: pass (for this page',
    'Automatic details omit record data'];
  let from = 0;
  order.forEach(part => { const i = text.indexOf(part, from); assert.ok(i >= from, part); from = i; });
});

test('an empty description and no errors still read clearly', () => {
  const d = D();
  const text = d.problemReportText({what: '', where: 'x', at: new Date(0), browser: 'b', screen: 's', summary: [], errors: [], checks: null});
  assert.match(text, /What happened:\n\(not described\)/);
  assert.match(text, /Recent page errors: none/);
  assert.match(text, /Connection checks: not run/);
});

test('what the person types is capped', () => {
  const d = D();
  const text = d.problemReportText({what: 'a'.repeat(5000), where: 'x', at: new Date(0), browser: 'b', screen: 's', summary: [], errors: [], checks: null});
  assert.ok(!text.includes('a'.repeat(2001)));
  assert.ok(text.includes('a'.repeat(2000)));
});

test('page errors keep where they happened, never the message, and only the last five', () => {
  const d = D();
  for (let i = 0; i < 7; i++) {
    const err = new TypeError('Cannot read BLD-2026-0042 at 123 Example St');
    err.stack = 'TypeError: Cannot read BLD-2026-0042\n    at renderAll (file:///C:/Users/someone/x.html:1:2)\n    at apply (x:1:1)';
    d.notePageError(err, new Date(i * 1000));
  }
  assert.equal(d.PROBLEM.errors.length, 5);
  assert.equal(d.PROBLEM.errors[0].at.getTime(), 2000);
  const where = d.PROBLEM.errors[4].where;
  assert.equal(where, 'TypeError in renderAll < apply');
});

test('the subject names the version', () => {
  const d = D();
  assert.equal(d.problemSubject('6.57'), 'Permit Dashboard problem report (v6.57)');
  assert.equal(d.problemSubject(null), 'Permit Dashboard problem report (vunknown)');
});

test('the draft goes through the contact-email route, with or without an address', () => {
  const d = D();
  d.CONFIG.EMAIL_MODE = 'mailto';
  const plan = d.planEmail(['someone@example.com'], d.problemSubject('6.57'), 'short body');
  assert.match(plan.url, /^mailto:someone@example\.com\?subject=Permit%20Dashboard%20problem%20report/);
  assert.match(d.planEmail([], 's', 'b').url, /^mailto:\?subject=s&body=b$/);
});

// SUP1 (6.67): only answers of the expected shape are used.
test('diagnostics answers are checked before use', () => {
  const d = D();
  const ok = {schema_version: 1, result: 'fail', state: 'cached', age_seconds: 125.9, extra: 'dropped',
    checks: [{check: 'ssrs', status: 'fail', message: 'm', role: 'backup', raw: 'dropped'}]};
  const v = d.validDiagnostics(ok);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), {result: 'fail', checks: [{check: 'ssrs', status: 'fail', message: 'm', role: 'backup'}], state: 'cached', age_seconds: 125});
  assert.deepEqual({...d.validDiagnostics({state: 'busy'})}, {state: 'busy'});
  const bad = [null, 'text', [], {}, {result: 'maybe', checks: []}, {result: 'pass'},
    {result: 'pass', checks: Array(41).fill({check: 'x', status: 'pass', message: ''})},
    {result: 'pass', checks: [{check: 'Bad Name', status: 'pass', message: ''}]},
    {result: 'pass', checks: [{check: 'ssrs', status: 'odd', message: ''}]},
    {result: 'pass', checks: [{check: 'ssrs', status: 'pass', message: 'x'.repeat(301)}]},
    {result: 'pass', checks: [{check: 'ssrs', status: 'pass', message: 7}]},
    {result: 'pass', checks: [{check: 'ssrs', status: 'pass', message: '', role: 'boss'}]},
    {result: 'pass', checks: [null]}];
  bad.forEach(b => assert.equal(d.validDiagnostics(b), null, JSON.stringify(b)));
});

test('a failed backup check is not a fault while the page loaded from the database', () => {
  const d = D();
  const report = {result: 'fail', checks: [
    {check: 'ssrs', status: 'fail', message: 'm', role: 'backup'},
    {check: 'ssrs_historic', status: 'fail', message: 'm', role: 'unused'},
    {check: 'python', status: 'pass', message: 'ok'}]};
  const fromDb = {main: {ok: true, via: 'database'}, historic: {ok: true, via: 'database'}};
  const s = d.problemCheckSummary(report, fromDb);
  assert.equal(s.overall, 'backup');
  assert.equal(s.notes.length, 2);
  assert.match(s.notes[0], /backup report server is unavailable; not needed now/);
  assert.match(s.notes[1], /not used on this computer/);
  // The backup is what the page needs once the database did not answer.
  assert.equal(d.problemCheckSummary(report, {main: {ok: false, via: ''}}).overall, 'fail');
  assert.equal(d.problemCheckSummary(report, {main: {ok: true, via: 'ssrs'}}).overall, 'fail');
  // A primary failure is always a fault; a skipped check is incomplete.
  assert.equal(d.problemCheckSummary({checks: [{check: 'ssrs_land_use', status: 'fail', message: '', role: 'primary'}]}, fromDb).overall, 'fail');
  assert.equal(d.problemCheckSummary({checks: [{check: 'ssrs', status: 'skipped', message: ''}]}, {}).overall, 'incomplete');
  const lines = d.diagnosticsLines({...report, state: 'cached', age_seconds: 190}, fromDb);
  assert.equal(lines[0], 'Connection checks: fail (for this page: works; a backup source is unavailable), from a run 3 minutes ago');
  assert.equal(lines[1], '- ssrs: fail [backup]. m');
  assert.match(lines[4], /^  note: ssrs: the backup/);
});

test('ages read in minutes', () => {
  const d = D();
  assert.equal(d.problemAgeText(10), 'under a minute ago');
  assert.equal(d.problemAgeText(60), '1 minute ago');
  assert.equal(d.problemAgeText(600), '10 minutes ago');
});

// PERF2 (6.68): the query processes' counts, as one information line.
test('database query process counts are kept only as whole numbers', () => {
  const d = D();
  const w = {running: true, started: 2, reused: 14, answered: 15, failed: 1, timed_out: 0, idle_ended: 1, fallbacks: 1, waiting: 1, busy: 0};
  const v = d.validDiagnostics({result: 'pass', checks: [], sql_workers: {...w, extra: 'dropped'}});
  assert.deepEqual({...v.sql_workers}, w);
  for (const bad of [{...w, started: -1}, {...w, reused: 1.5}, {...w, failed: '2'}, {started: 1}, [], 'x']) {
    assert.equal(d.validDiagnostics({result: 'pass', checks: [], sql_workers: bad}).sql_workers, undefined, JSON.stringify(bad));
  }
  const lines = d.diagnosticsLines(v, {});
  assert.equal(lines[lines.length - 1], '- database query processes (information): started 2, reused 14, answered 15, failed 1, timed out 0, ended when idle 1, fallbacks 1; now waiting 1, busy 0');
  assert.equal(lines[0], 'Connection checks: pass (for this page: everything checked works)');
  assert.equal(d.workerStatsLine({running: false, fallbacks: 0}), '- database query processes (information): not kept running here; fallbacks 0');
});

// 6.94: guided questions, context and the server's recent warnings.
test('each kind asks its own questions and the answers lead the report', () => {
  const d = D();
  assert.deepEqual(Array.from(d.PROBLEM_KINDS, k => k.id), ['error', 'data', 'slow', 'hard', 'idea', 'other']);
  const text = d.problemReportText({kind: 'idea', trying: 'Weekly issuance totals', expected: 'A count per week',
    what: 'I count by hand', often: 'Every day', impact: 'It is not urgent', record: ' bldres-2099-00001 ',
    where: 'Building Code Review > Issuance (iss)', selections: ['Search: none'], incomplete: ['Incomplete information: none flagged'],
    at: new Date('2026-12-17T15:00:00Z'), local: '2026-12-17 9:00:00 AM local (UTC-06:00)', browser: 'Edge 158', screen: '1x1',
    setup: ['Running in: the desktop app'], trail: ['Recent actions: none recorded'], summary: ['Server version: 6.94'],
    sourceErrors: [], errors: [], serverLog: {count: 0, lines: []}, checks: null, usage: ['Use on this computer: nothing counted yet']});
  const order = ['Kind of report: An idea or a request for something new', 'What part of your work is this for?', 'Weekly issuance totals',
    'What would help?', 'A count per week', 'What happened:', 'I count by hand', 'How often it would be used: Every day',
    'Effect on work: It is not urgent', 'Permit or record: BLDRES-2099-00001', 'paste it here', 'Where: Building Code Review > Issuance (iss)',
    'Search: none', 'Incomplete information: none flagged', 'When: 2026-12-17 9:00:00 AM local (UTC-06:00); 2026-12-17T15:00:00.000Z',
    'Running in: the desktop app', 'Recent actions: none recorded', 'Server version: 6.94', 'Recent page errors: none',
    'Recent server warnings: none since the server started', 'Connection checks: not run', 'Use on this computer'];
  let from = 0;
  order.forEach(part => { const i = text.indexOf(part, from); assert.ok(i >= from, part); from = i; });
});

test('unknown choices and odd record numbers are not passed through', () => {
  const d = D();
  const text = d.problemReportText({kind: 'bogus', trying: '', expected: '', what: '', often: 'whenever <b>', impact: 'x',
    record: 'BLD 1; DROP', where: 'x', at: new Date(0), browser: 'b', screen: 's', summary: [], errors: [], checks: null});
  assert.match(text, /^Kind of report: \(not chosen\)/);
  assert.match(text, /How often: \(not answered\)/);
  assert.match(text, /Effect on work: \(not answered\)/);
  assert.match(text, /Permit or record: \(not given\)/);
  assert.equal(d.problemRecordId('ldrres-2099-1'), 'LDRRES-2099-1');
  assert.equal(d.problemRecordId('<x>'), '');
});

test('server warnings are checked, then listed newest last', () => {
  const d = D();
  assert.equal(d.validSupportLog(null), null);
  assert.equal(d.validSupportLog({count: 1, lines: [{minutes_ago: 1, level: 'DEBUG', text: 'x'}]}), null);
  assert.equal(d.validSupportLog({count: -1, lines: []}), null);
  assert.equal(d.validSupportLog({count: 1, lines: [{minutes_ago: 1, level: 'ERROR', text: 'x'.repeat(301)}]}), null);
  const log = d.validSupportLog({count: 30, extra: 1, lines: [{minutes_ago: 0, level: 'WARNING', text: 'Site Plan from live Accela data failed (504); using the daily copy', raw: 'dropped'}]});
  assert.deepEqual([...d.problemServerLogLines(log)], ['Recent server warnings (30 since the server started, last 1 shown):',
    '- now WARNING Site Plan from live Accela data failed (504); using the daily copy']);
  assert.deepEqual([...d.problemServerLogLines(null)], ['Recent server warnings: not available']);
  assert.deepEqual([...d.problemServerLogLines({error: 'HTTP 404'})], ['Recent server warnings: could not be read (HTTP 404)']);
});

test('selections name staff and searches only with consent', () => {
  const d = D();
  const s = {search: '123 Example St', cats: ['Needs Review'], needSubs: [], preset: 'mine', myReviewer: 'Pat Example',
    revs: ['Pat Example', 'Sam Test'], groups: [], taskType: '', count: '12 of 340 permits shown', capped: 0, drawerOpen: true};
  const without = d.problemSelectionLines(s, false).join('\n');
  assert.doesNotMatch(without, /Example|Sam Test/);
  assert.match(without, /Search: \(left out\)/);
  assert.match(without, /Staff: 2 names \(names left out\)/);
  assert.match(without, /Queue: mine, reviewer \(name left out\)/);
  assert.match(without, /Shown: 12 of 340 permits shown/);
  assert.match(without, /Full Details window: open/);
  const withNames = d.problemSelectionLines(s, true).join('\n');
  assert.match(withNames, /Search: \u201c123 Example St\u201d/);
  assert.match(withNames, /Staff: Pat Example, Sam Test/);
  const insp = d.problemSelectionLines({layout: 'routes', mode: 'today', search: '', inspectors: ['Lee Placeholder'], categories: [],
    statuses: ['Scheduled'], hideDone: true, sort: 'time', folded: 2, drawerOpen: false}, false).join('\n');
  assert.match(insp, /Inspections view: today's inspections/);
  assert.match(insp, /Inspectors: 1 inspector \(names left out\); category: none; status: Scheduled; hide completed: yes; sort: time/);
  assert.match(insp, /Folded groups: 2/);
});

test('report failures give the stage and code, never the message', () => {
  const d = D();
  const err = new Error('HTTP 502\n\n<html>BLDRES-2099-00001 at C:\\Users\\someone</html>');
  err.stage = 'fetch';
  const t = new Error('Main request timed out'); t.stage = 'fetch'; t.timedOut = true;
  const lines = d.problemSourceErrorLines({main: {label: 'Main', error: err}, historic: {label: 'Historic', error: null}, x: {label: 'X', error: t}});
  assert.deepEqual([...lines], ['Report failures:', '- Main: fetch, HTTP 502', '- X: fetch, timed out']);
  assert.deepEqual([...d.problemSourceErrorLines({})], []);
});

test('setup lines say how the dashboard runs, and an older server says so', () => {
  const d = D();
  const start = new Date('2026-12-17T14:00:00Z'), now = new Date('2026-12-17T15:05:00Z');
  assert.deepEqual([...d.problemSetupLines({app: 'desktop app', server_minutes: 125, python: '3.14',
    sources: {main: 'auto', historic: 'database', land_use: 'auto'}}, start, now)],
    ['Running in: the desktop app; page open 1 h 5 min; server running 2 h 5 min; Python 3.14',
     'Data source settings: main auto, Historic database, Site Plan auto']);
  assert.match(d.problemSetupLines(null, start, now)[0], /^Running in: unknown \(an older server/);
});

test('the action trail keeps the last 25, and page errors join it', () => {
  const d = D();
  for (let i = 0; i < 30; i++) d.noteProblemAction('clicked #b' + i, new Date(2026, 11, 17, 9, 0, i));
  assert.equal(d.PROBLEM_TRAIL.items.length, 25);
  assert.equal(d.PROBLEM_TRAIL.items[0].text, 'clicked #b5');
  const err = new TypeError('x'); err.stack = 'TypeError: x\n    at renderAll (a:1:1)';
  d.notePageError(err, new Date(2026, 11, 17, 9, 1, 0));
  const lines = d.problemTrailLines(d.PROBLEM_TRAIL.items);
  assert.equal(lines[0], 'Recent actions (oldest first, this computer\'s clock):');
  assert.equal(lines[lines.length - 1], '- 9:01:00 AM page error: TypeError in renderAll');
  assert.deepEqual([...d.problemTrailLines([])], ['Recent actions: none recorded']);
});

test('usage counts list the most used first and ignore bad entries', () => {
  const d = D();
  assert.deepEqual([...d.problemUsageTop({a: 2, b: 5, c: 'x', e: -1, f: 2}, 2)], ['b 5', 'a 2']);
  const lines = d.problemUsageLines({since: '2026-12-01', views: {'Zoning (zon)': 4}, actions: {'#copyListBtn': 3}});
  assert.deepEqual([...lines], ['Use on this computer since 2026-12-01 (counts only):', '- views opened: Zoning (zon) 4', '- controls used most: #copyListBtn 3']);
  assert.deepEqual([...d.problemUsageLines({since: 'x', views: {}, actions: {}})], ['Use on this computer: nothing counted yet']);
});

test('7.66: a use counted under the earlier capitals goes on under that name', () => {
  const d = D();
  assert.equal(d.problemUsageKey({'permit row: Full details': 40}, 'permit row: Full Details'), 'permit row: Full details');
  assert.equal(d.problemUsageKey({'a': 1}, 'permit row: Full Details'), 'permit row: Full Details');
});

test('the browser line also reads Chromium without its brand', () => {
  const d = D();
  assert.equal(d.browserLine('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0.0.0 Safari/537.36'), 'Chrome 140');
});
