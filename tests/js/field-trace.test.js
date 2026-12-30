"use strict";
// QC1, page half: every field a registered query returns reaches the place
// staff read it, for its own permit only. tests/fixtures/field_trace.json is
// the hand-written table (field, table cell, where it shows, which clock it
// starts); tests/fixtures/field_trace_answers.json is what the real SQL
// answers for two permits whose every cell is a marker, with the value each
// field must have (tools/make_field_trace.py). Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const read = n => JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures', n), 'utf8')).sources;
const TABLE = read('field_trace.json');
// "like": the columns not written are that entry's.
for (const [k, e] of Object.entries(TABLE)) if (e.like) TABLE[k] = {...TABLE[e.like], ...e, columns: {...TABLE[e.like].columns, ...e.columns}};
const ANSWERS = read('field_trace_answers.json');
// The page's own Date class with the clock stopped.
class Clock extends Date { constructor(...a) { super(...(a.length ? a : [2099, 2, 18, 9, 0, 0])); } static now() { return new Clock().getTime(); } }
const NOW = new Clock();
const SOURCE = {'tasks:letter': 'tasks', 'tasks:unassigned': 'tasks', 'intake:asked': 'intake', 'intake:asked_again': 'intake', 'intake:trade': 'intake', 'issuance:sign': 'issuance', active_workflow: 'main', issued_contacts: 'issuedContacts', issued_inspections: 'issuedInspections',
  certificate_contacts: 'certificateContacts', land_use: 'landuse', land_use_live: 'landuse'};
// The list a companion adds to.
const WITH = {tasks: 'active_workflow', issued_contacts: 'issued', issued_inspections: 'issued', certificate_contacts: 'certificates'};
const VIEWS = {active_workflow: ['plan', 'zon'], tasks: ['plan'], 'tasks:letter': ['sign'], 'tasks:unassigned': ['sign'], 'intake:asked': ['needinfo'], 'intake:trade': ['intake'], 'intake:asked_again': ['needinfo'], historic: ['hist'], issuance: ['issue'], 'issuance:sign': ['sign'], intake: ['intakeother'], issued: ['issued'],
  issued_contacts: ['issued'], issued_inspections: ['issued'], certificates: ['co'], certificate_contacts: ['co'], land_use: ['lu'], land_use_live: ['lu']};

const ENTITIES = {amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#039': "'", nbsp: ' '};
const words = html => html.replace(/<[^>]*>/g, ' ').replace(/&([a-z#0-9]+);/g, (m, k) => ENTITIES[k] || m).replace(/\s+/g, ' ');

function domain(view) {
  const D = load({Date: Clock, document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: view}; }}});
  D.STATE.today = new Clock(NOW);
  return D;
}
const PAGES = {};
const page = view => PAGES[view] || (PAGES[view] = domain(view));

// The answer without one field of one permit's row (its value is NULL).
function without(source, record, column, kind) {
  const entry = TABLE[source], key = entry.record || 'RecordID';
  return ANSWERS[source].xml.split('\n').map(line => !line.startsWith('<Details ') || !line.includes(key + '="' + record + '"') ||
    (kind && !line.includes(' ' + entry.by + '="' + kind + '"')) ? line : line.replace(new RegExp(' (?:Det_)?' + column + '="[^"]*"'), '')).join('\n');
}

function show(D, view, answers) {
  Object.keys(D.REPORT_SOURCES).forEach(id => { D.REPORT_SOURCES[id].snapshot = null; });
  Object.entries(answers).forEach(([name, xml]) => {
    const r = D.REPORT_SOURCES[SOURCE[name] || name];
    Object.assign(r, {error: null, at: new Clock(NOW), readAt: NOW.getTime(), freshness: 'live', via: 'database', schema: r.contract.schema, source: 'server', requested: true, snapshot: r.parse(xml, 'test')});
  });
  const data = D.combineReports();
  D.STATE.reports = data.reports;
  D.STATE.byId = data.permits;
  D.STATE.permits = Array.from(data.permits.values());
  D.STATE.recordFacts = D.STATE.tasks = null;
  return data;
}
// Everything staff can read of one permit, by place.
function places(D, view, p) {
  if (!p) return {listed: 'no'};
  const row = {getAttribute: () => p.record_id}, clock = D.recordClock(p, view);
  return {
    listed: D.REVIEW_TYPES.map(v => v.id).filter(v => D.permitInReviewType(p, v, D.STATE.permits, NOW)).join(' ') || 'no',
    row: words(D.renderOneRecord(p)) + ' ' + D.listCopyRow(row, view).join(' '),
    // The hover text of a status: what to verify (7.77).
    hover: words((D.renderOneRecord(p).match(/class="st-pill[^>]* title="[^"]*"/g) || []).join(' ')),
    // The window's head (address, buttons) and its body.
    details: words(D.drawerIdentHtml(p) + ' ' + D.drawerActionsHtml(p, D.accelaLinkFor(p)) + ' ' + D.drawerHtml(p, view)),
    contacts: JSON.stringify([p.contacts, p.designers]),
    email: JSON.stringify([D.emailFields(p, D.templateScopeFor(view)), D.emailChoices(view, p).map(t => t.id)]),
    search: D.recordSearchText(p),
    link: D.accelaLinkFor(p).url,
    clock: [clock.date, clock.days, clock.label].join(' ')
  };
}
// The two answers read on their own: one permit's inspections when Full
// details opens, and the review history behind the Metrics panel.
function alone(source, xml) {
  const D = page('issued'), out = {}, ids = ['a', 'b'].map(w => ANSWERS[source].values[w][0].RecordID);
  ['a', 'b'].forEach((who, i) => {
    if (source === 'inspections') {
      const lines = xml.split('\n').filter(l => !l.startsWith('<Details ') || !l.includes('"' + ids[1 - i] + '"')).join('\n');
      const text = lines.replace('<Report ', '<Report DashboardSchema="1" DashboardScope="record=' + ids[i] + '" ');
      out[who + ' issued'] = {details: D.inspectionsHtml({record_id: ids[i]}, {rows: D.parseScopedAnswer('inspections', text, 'test').rows})};
      out[who + ' issued'].details = words(out[who + ' issued'].details.replace(/<tr data-inspection="(\w+)"/, '$1 <tr'));
    } else {
      const rows = D.parseHistoryXml(xml, 'test').filter(r => r.RecordID === ids[i]);
      out[who + ' plan'] = {metrics: JSON.stringify(D.historyMetrics(rows, 'plan', NOW)),
        panel: words(D.historyHtml(D.historyMetrics(rows, 'plan', NOW)))};
    }
  });
  return out;
}
function snapshot(source, xml) {
  if (!VIEWS[source]) return alone(source, xml);
  const out = {};
  for (const view of VIEWS[source]) {
    const D = page(view), answers = {};
    if (WITH[source]) answers[WITH[source]] = ANSWERS[WITH[source]].xml;
    answers[source] = xml;
    const data = show(D, view, answers);
    for (const who of ['a', 'b']) {
      const key = TABLE[source].record || 'RecordID', id = ANSWERS[source].values[who][0][key];
      out[who + ' ' + view] = places(D, view, data.permits.get(id));
    }
  }
  return out;
}

const DAY = /^\d{4}-\d\d-\d\d/;
const usDate = v => v.slice(5, 7) + '/' + v.slice(8, 10) + '/' + v.slice(0, 4);
const money = v => '$' + Number(v).toLocaleString('en-US');
// How staff see a stored value: a date as MM/DD/YYYY, a telephone number as
// (608) 555-0100, an amount with its dollar sign. A list of related records
// must show every numbered part.
function seen(text, value) {
  const all = text.toLowerCase();
  return value.split('~').filter((part, i, parts) => parts.length === 1 || /\d/.test(part)).every(part => {
    const forms = [part, part.replace(/,/g, '')];
    if (DAY.test(part)) forms.push(usDate(part));
    if (/^\d{3}-\d{3}-\d{4}$/.test(part)) forms.push('(' + part.slice(0, 3) + ') ' + part.slice(4));
    if (/^\d{4}$/.test(part)) forms.push(money(part));
    return forms.some(form => all.includes(form.toLowerCase()));
  });
}
// A stored date as this answer writes dates.
const written = (value, like) => like[10] === 'T' ? value.replace(' ', 'T') : value;
const FIELDS = {}, ARRIVAL = {};
for (const [source, entry] of Object.entries(TABLE)) {
  if (source === 'site_places') continue;        // read by the server, which answers with the matches: tests/test_field_trace.py
  const into = ['route_day', 'inspection_actuals'].includes(source) ? ARRIVAL : FIELDS;    // the server reads these two
  into[source] = (entry.rows ? Object.entries(entry.rows) : [[null, entry.columns]]).flatMap(([kind, columns], i) =>
    Object.entries(columns).map(([column, [, shows]]) => ({column, kind, name: source + (kind ? ' ' + kind : '') + '.' + column,
      a: ANSWERS[source].values.a[i][column], b: ANSWERS[source].values.b[i][column], shows: shows.split(' '),
      record: ANSWERS[source].values.a[i][entry.record || 'RecordID']})));
}
const BASE = {};
const base = source => BASE[source] || (BASE[source] = snapshot(source, ANSWERS[source].xml));
const joined = (shot, who, place) => Object.keys(shot).filter(k => k[0] === who).map(k => shot[k][place]).join('\n');

// Every field not where the table says it shows, or on the other permit.
function missing(source, shot) {
  const out = [];
  for (const f of FIELDS[source]) for (const place of f.shows.filter(s => !/^~|^required$|^unused$/.test(s))) {
    for (const [who, own, other] of [['a', f.a, f.b], ['b', f.b, f.a]]) {
      const text = joined(shot, who, place);
      if (!seen(text, own)) out.push(f.name + ' is not in ' + place + ' of permit ' + who.toUpperCase() + ' (' + own + ')');
      if (other !== own && seen(text, other)) out.push(f.name + ' of the other permit is in ' + place + ' of permit ' + who.toUpperCase());
    }
  }
  return out;
}
// Every place that did not follow permit A's field when it was dropped.
function unmoved(f, source) {
  let cut;
  try { cut = snapshot(source, without(source, f.record, f.column, f.kind)); }
  catch (e) { return f.shows.includes('required') ? [] : [f.name + ': the page refused the answer without it: ' + e.message]; }
  if (f.shows.includes('required')) return [f.name + ': an answer without it must be refused'];
  const shot = base(source), out = [], moved = who => [...new Set(Object.keys(shot).filter(k => k[0] === who)
    .flatMap(k => Object.keys(shot[k]).filter(place => shot[k][place] !== cut[k][place])))];
  if (moved('b').length) out.push(f.name + ' of permit A changed ' + moved('b') + ' of permit B');
  const changed = moved('a');
  if (f.shows[0] === 'unused') return changed.length ? out.concat(f.name + ' is not used, but dropping it changed ' + changed) : out;
  // A date must say that it starts an age or goes into an email: there a date
  // of another meaning does harm.
  const said = f.shows.map(s => s.replace('~', ''));
  if (DAY.test(f.a)) out.push(...['clock', 'email'].filter(s => changed.includes(s) && !said.includes(s)).map(s => f.name + ' is used in ' + s + ', which the table does not say'));
  return out.concat(f.shows.map(s => s.replace('~', '')).filter(s => !changed.includes(s))
    .map(s => f.name + ': ' + s + ' does not depend on it'));
}

for (const source of Object.keys(FIELDS)) {
  test('QC1 page: every ' + source + ' field is where staff read it, on its own permit only', () => {
    assert.deepEqual(missing(source, base(source)), []);
    assert.deepEqual(FIELDS[source].flatMap(f => unmoved(f, source)), []);
  });
}

// tests/test_field_trace.py follows the two arrival views through the server;
// here its answer reaches the stop's line on the Inspections board.
test('QC1 page: a stop on the Inspections board shows its own permit, address, type, people, time and note', () => {
  const D = page('plan'), wrong = [];
  const read = D.parseArrivalEnvelope(ANSWERS.route_day.server, '2099-03-18');
  assert.ok(read.ok, read.problem);
  const board = D.arrivalBoard(read.env, {});
  const html = D.arrivalBoardHtml(board, D.arrivalTrust(read.env, Date.parse('2099-03-18T15:30:00Z'), '2099-03-18')).split('<li class="arr-stop');
  assert.equal(html.length, 3);
  for (const f of Object.values(ARRIVAL).flat().filter(x => x.shows.includes('board'))) for (const [own, other] of [[f.a, f.b], [f.b, f.a]]) {
    const line = words('<' + html.find(x => x.includes(own === f.a ? f.record : f.record.replace(/1$/, '2'))));
    const clock = v => v.replace(/^0(\d:\d\d)$/, '$1');
    if (!seen(words(html.join('<')), clock(own))) wrong.push(f.name + ' is not on the board (' + own + ')');
    if (!f.column.startsWith('Inspector') && (!seen(line, clock(own)) || seen(line, clock(other)))) wrong.push(f.name + ' is not on its own stop (' + own + ')');
  }
  assert.deepEqual(wrong, []);
});

// The rule is written here, not taken from the page: weekdays after the start
// for reviews (no City holiday falls between 20 January and this day),
// calendar days for issued permits and certificates.
function daysSince(start, calendar) {
  const [y, m, d] = start.slice(0, 10).split('-').map(Number);
  let n = 0;
  for (let t = Date.UTC(y, m - 1, d) + 864e5; t <= Date.UTC(2099, 2, 18); t += 864e5) if (calendar || new Date(t).getUTCDay() % 6) n++;
  return n;
}
test('QC1 page: the age starts from the dates the table names, in order, and from no other date', () => {
  const wrong = [];
  for (const [source, entry] of Object.entries(TABLE)) for (const [view, dates] of Object.entries(entry.clock || {})) {
    let xml = ANSWERS[source].xml;
    const line = l => l.startsWith('<Details ') && l.includes('="' + FIELDS[source][0].record + '"');
    const clock = () => snapshot(source, xml)['a ' + view].clock;
    for (const column of dates) {
      const f = FIELDS[source].find(x => x.column === column), at = clock();
      const want = usDate(f.a) + ' ' + daysSince(f.a, ['issued', 'co'].includes(view)) + ' ';
      if (!at.startsWith(want)) wrong.push(f.name + ' must start the clock of ' + view + ': ' + want + 'not ' + at);
      if (f.shows.includes('required')) { xml = null; break; }
      xml = xml.split('\n').map(l => line(l) ? l.replace(new RegExp(' (?:Det_)?' + column + '="[^"]*"'), '') : l).join('\n');
    }
    // With none of them the age is unknown, whatever other dates the row has.
    if (xml && /\d/.test(clock())) wrong.push(source + ' without ' + dates + ': ' + view + ' still shows an age: ' + clock());
  }
  assert.deepEqual(wrong, []);
});

// The checks above can fail: each visible field, exchanged between the two
// permits or replaced by another date of its row, is reported by its name.
test('QC1 page: exchanging any field between two permits is reported by name', () => {
  const silent = [];
  for (const source of Object.keys(FIELDS)) for (const f of FIELDS[source]) {
    // Exchanging the record numbers exchanges every other field instead.
    if (f.a === f.b || f.a === f.record || !f.shows.some(s => /^[a-z]/.test(s) && s !== 'unused' && s !== 'required')) continue;
    const swapped = ANSWERS[source].xml.split('\n').map(l => {
      if (!l.startsWith('<Details ') || (f.kind && !l.includes(' ' + TABLE[source].by + '="' + f.kind + '"'))) return l;
      return l.replace(new RegExp('( (?:Det_)?' + f.column + '=")([^"]*)"'), (m, head, v) => head + (l.includes('="' + f.record + '"') ? written(f.b, v) : written(f.a, v)) + '"');
    }).join('\n');
    if (!missing(source, snapshot(source, swapped)).some(m => m.startsWith(f.name + ' '))) silent.push(f.name);
  }
  assert.deepEqual(silent, []);
});
test('QC1 page: a due date in the place of a start is reported by name', () => {
  for (const [source, start] of [['tasks:letter', 'StatusDate'], ['issuance', 'StatusDate']]) {
    const xml = ANSWERS[source].xml.replace(new RegExp(' ' + start + '="[^"]*"', 'g'), ' ' + start + '="2099-03-11T00:00:00"');
    assert.ok(missing(source, snapshot(source, xml)).includes(source + '.' + start + ' is not in clock of permit A (' +
      ANSWERS[source].values.a[0][start] + ')'));
  }
});

// The cases staff met, on the same SQL answers. people: whose addresses
// Contact and Create Email may offer; clock: the date the age starts from;
// null: not reported, so unknown and never zero or another report's.
const V = ANSWERS.issuance.values.a[0], M = ANSWERS.active_workflow.values.a[0];
const drop = (xml, pattern) => xml.replace(new RegExp(' (?:' + pattern + ')="[^"]*"', 'g'), '')
  .replace(/DashboardColumns="([^"]*)"/, (m, list) => 'DashboardColumns="' + list.split(' ').filter(c => !new RegExp('^(?:' + pattern + ')$').test(c)).join(' ') + '"');
const PERMIT = V.RecordID;
const onMain = ANSWERS.active_workflow.xml.split(M.RECORD_ID).join(PERMIT);
const CASES = [
  {title: 'on the issuance queue only', main: null, issuance: x => x, people: [V.ApplicantEmail, V.ProfEmail], clock: V.StatusDate},
  {title: 'on both reports: only the main report\'s people', main: onMain, issuance: x => x, people: [M.ASI_EMAIL, M.Prof_Email], clock: V.StatusDate},
  {title: 'on both reports, whose keys name two records', main: onMain.split(M.T_ID1).join('99QCZ'), issuance: x => x, people: [M.ASI_EMAIL, M.Prof_Email], clock: V.StatusDate, conflict: true},
  {title: 'its professional removed in Accela', main: null, issuance: x => drop(x, 'Prof\\w+'), people: [V.ApplicantEmail], clock: V.StatusDate},
  {title: 'an older export without contacts and dates', main: null, issuance: x => drop(x, 'Prof\\w+|Applicant\\w+|IntakeDate|FiledDate|StatusDate'), people: [], clock: null},
  {title: 'an older export beside the main report', main: onMain, issuance: x => drop(x, 'Prof\\w+|Applicant\\w+|IntakeDate|FiledDate|StatusDate'), people: [M.ASI_EMAIL, M.Prof_Email], clock: M.Intake_STATUS_DATE},
  {title: 'a balance due and no status yet', main: null, issuance: x => drop(x, 'Status'), people: [V.ApplicantEmail, V.ProfEmail], clock: V.IntakeDate}
];
const addressesOf = p => Object.values(p.contacts).concat(Object.values(p.designers)).map(c => c[2]).filter(Boolean).sort();
test('QC1 page: the cases staff met offer the right people and count from the right date', () => {
  const D = page('issue');
  for (const c of CASES) {
    const answers = {issuance: c.issuance(ANSWERS.issuance.xml)};
    if (c.main) answers.active_workflow = c.main;
    const p = show(D, 'issue', answers).permits.get(PERMIT), clock = D.recordClock(p, 'issue');
    assert.deepEqual(addressesOf(p), c.people.slice().sort(), c.title + ': people');
    assert.deepEqual([clock.date, clock.days], c.clock ? [usDate(c.clock), daysSince(c.clock)] : ['', null], c.title + ': clock');
    assert.equal(!!D.identityConflict(p), !!c.conflict, c.title + ': identity');
  }
});
test('QC1 page: people missing from an answer never change readiness', () => {
  // Paid, invoiced, nothing held or open: ready, with or without people.
  const clear = ANSWERS.issuance.xml.replace(/ (Balance|FeeNew|FeeNewAmount|Holds|OtherOpenCount|BuildingCount)="[^"]*"/g, ' $1="0"').replace(/ RecordStatus="[^"]*"/g, ' RecordStatus="In Process"').replace(/ (OtherOpen|BuildingNotIssued)="[^"]*"/g, '');
  const D = page('issue'), verdict = xml => {
    const p = show(D, 'issue', {issuance: xml}).permits.get(PERMIT), task = D.reviewTasks(p, 'iss')[0];
    return [D.issuanceVerdict(p, D.sourceContext(NOW, D.STATE.reports)).text, task.cat, task.sub];
  };
  for (const xml of [ANSWERS.issuance.xml, clear]) assert.deepEqual(verdict(drop(xml, 'Prof(?!Count)\\w+|Applicant\\w+')), verdict(xml));
  assert.equal(verdict(clear)[0], 'Ready To Issue.');
  assert.match(verdict(ANSWERS.issuance.xml)[0], /needs verification/);
});
