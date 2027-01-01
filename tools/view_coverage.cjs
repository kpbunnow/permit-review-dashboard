// What is proven for every registered view (FND-02; development only, offline,
// synthetic records, no packages).
//
//   node tools/view_coverage.cjs            check, and print the matrix
//   node tools/view_coverage.cjs --write    also write docs/VIEW_COVERAGE.md
//   node tools/view_coverage.cjs --check    check, and fail if that file is old
//
// docs/VIEW_COVERAGE.json names the capabilities a list view has and, for each,
// where it is proven. It decides nothing: REVIEW_TYPES declares the views
// (15-review-types.js), docs/DECISION_COVERAGE.json names the hand-written
// decision cases, and the CHECKS below only ask whether the surfaces that show
// one record say the same thing. They run over every record that a registered
// view lists in tests/js/view-worlds.js, so a new view is checked by being
// registered, and fails until it has records there, evidence or a reason.
//
// A test that only names a capability proves it for no view (ARCH-01C): it must
// say which views it had when it ran (`held` in view-worlds.js, checked there).
'use strict';
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const W = require('../tests/js/view-worlds.js');
const read = name => fs.readFileSync(path.resolve(root, name), 'utf8');
const words = html => String(html).replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// One record as every surface shows it. s: a world; v: the view.
function surfaces(s, v, p){
  const D = s.D, row = W.rowOf(D, p), html = D.drawerHtml(p, v.id), cells = {};
  for (const m of (/<dl class="dr-decision[^]*?<\/dl>/.exec(html) || [''])[0].matchAll(/<dt>([^]*?)<\/dt><dd>([^]*?)<\/dd>/g)) cells[words(m[1])] = words(m[2]);
  const task = D.selectedTask(p, v.track), mine = (s.found.get(p.record_id) || []).filter(f => f.destination === v.id);
  return {D, s, v, p, row, html, cells, first: words(Object.values(cells)[0] || ''), task, mine, copied: D.listCopyRow(row, v.id), clock: D.rowClock(row, v.id),
    // What the Action Center says of the task the row shows.
    lead: (task ? mine.find(f => f.leads && f.task.id === task.id && f.task.track === task.track) : mine.find(f => f.leads)) || null};
}

// Full Details says some steps in words of its own (7.54, 7.79): a certificate
// lists its open items, and unverified issuance is a sentence.
const SAME_STEP = {'Wait for the open items': /^Still open/m, 'Check payment': /^Still open.* fee /m, 'Verify in Accela': /^Still open.*verify /im,
  'Complete the certificate task': /Complete it there/, 'Check issuance in Accela': /readiness not verified/};

// capability: (surfaces of one record) => what is wrong, '' when it agrees, or
// null when the record has nothing to compare (that proves nothing).
const CHECKS = {
  identity: x => x.copied[0] !== x.p.record_id ? 'copied as ' + x.copied[0] : x.copied[1] !== String(x.p.address || '').toUpperCase() ? 'copied with the address ' + x.copied[1] : !x.html.includes('data-record-id="' + x.p.record_id + '"') ? 'Full Details is of another record' :
    !x.D.recordIdentity(x.p) ? 'no identity' : '',
  eligibility: x => !x.D.inReviewType(x.row, x.v.id) ? 'selected, but its row is not in the list' : x.mine.some(f => f.p !== x.p) ? 'a recommendation of another record' : '',
  assignment: x => {
    if (!x.task) return null;
    const who = x.D.taskStaff(x.task), said = x.cells['Assigned To'];
    if (who && x.copied[3] !== who) return 'the row has ' + who + ', the copy ' + x.copied[3];
    if (who && said !== undefined && !said.includes(who)) return 'the row has ' + who + ', Full Details ' + said;
    return x.lead && x.lead.staff && x.lead.staff !== (x.D.REVIEW_TRACKS[x.v.track] || {}).team && x.lead.staff !== x.copied[3] ? x.lead.staff + ' in the Action Center, ' + x.copied[3] + ' on the row' : who || x.lead && x.lead.staff ? '' : null;
  },
  status: x => {
    if (!x.task) return null;
    const said = x.D.taskStatusText(x.v.track, x.task.status, x.task.sub, x.task.recordStatus);
    if (!x.D.CATEGORY_ORDER.includes(x.task.cat)) return 'its category is ' + x.task.cat;
    if (!x.first.toLowerCase().includes(String(said).toLowerCase())) return 'the row says ' + said + ', Full Details ' + x.first;
    return !x.copied[4] ? 'the copy has no status' : '';
  },
  action: x => !x.lead ? null : !x.lead.action ? 'no action' : x.cells['Waiting On'] || Object.values(x.cells).some(c => c.toLowerCase().includes(x.lead.action.toLowerCase())) ||
    (SAME_STEP[x.lead.action] || /(?!)/).test(Object.entries(x.cells).map(c => c.join(' ')).join('\n')) ? '' :
    'the Action Center says ' + x.lead.action + ', Full Details ' + (x.cells['Next Step'] || 'nothing'),
  aging: x => {
    const days = x.clock.days;
    if (x.copied[5] !== x.clock.date || (x.copied[6] === '' ? null : x.copied[6]) !== (days === undefined || Number.isNaN(days) ? null : days)) return 'the copied date or age is not the row\'s';
    if (days !== null && !new RegExp('(^|\\D)' + days + ' (business )?days?\\b').test(x.cells.Age)) return 'the row has ' + days + ' days, Full Details ' + x.cells.Age;
    if (days !== null && !/Counted from/.test(x.cells.Age)) return 'Full Details does not say what the age counts from';
    return x.lead && x.lead.days !== null && days !== null && x.lead.days !== days ? x.lead.days + ' days in the Action Center, ' + days + ' on the row' : '';
  },
  warning: x => {
    if (!x.task || !x.lead) return null;
    const late = / is-(alert|warn)"/.test(x.html), said = x.mine.some(f => /-(LIMIT|FOLLOWUP)$/.test(f.ruleId) && f.task.id === x.task.id);
    return late === said ? '' : said ? 'past its limit in the Action Center, not in Full Details' : 'past its limit in Full Details, not in the Action Center';
  },
  search: x => { const blob = x.D.recordSearchText(x.p); return [x.p.record_id, x.p.address, x.task && x.D.taskStaff(x.task)].filter(Boolean).find(w => !blob.includes(String(w).toLowerCase())) ? 'not found by its number, address or person' : ''; },
  copy: x => x.copied.length < x.D.LIST_COPY_COLUMNS.length ? 'cells are missing' : /\t|\n/.test(x.D.listCopyTable([x.copied], x.copied.map(String)).text.split('\r\n')[1].split('\t').length !== x.copied.length ? '\t' : '') ? 'a cell breaks the table' : '',
  links: x => {
    const link = x.D.accelaLinkFor(x.p), at = x.copied.recordLink;
    if (link.url && !/^https:\/\//.test(link.url)) return 'its link is ' + link.url;
    return (at ? at.url : '') !== (link.url || '') ? 'the copied link is not the row\'s' : '';
  },
  contacts: x => { // A contact is [name, phone, email].
    const all = Object.values(x.p.contacts || {}).concat(Object.values(x.p.designers || {})), mails = all.flatMap(c => x.D.splitEmails(c[2] || '')).map(e => e.toLowerCase()), shown = x.html.toLowerCase();
    const other = (shown.match(/contact-\d+@example\.com/g) || []).find(e => !mails.includes(e));
    return !mails.length ? null : mails.some(e => !shown.includes(e)) ? 'Full Details does not show its contact' : other ? 'Full Details shows a contact of another record' : '';
  },
  email: x => {
    const choices = x.D.emailChoices(x.v.id, x.p);
    for (const t of choices) {
      const subject = t.subjectFn(x.p), body = t.body(x.p);
      if (!subject.includes(x.p.record_id)) return t.id + ': its subject does not name the record';
      const other = (subject + ' ' + body).match(/\b[A-Z]{3,6}-2099-\d{5}\b/g) || [];
      if (other.some(id => id !== x.p.record_id && !(x.p.description || '').includes(id))) return t.id + ': names another record';
    }
    return choices.length ? '' : null;
  },
  actions: x => !x.mine.length ? null : x.mine.some(f => !f.explanation || !x.D.findingEvidence(f, x.s.ctx).length) ? 'a recommendation without a reason' : '',
};

// The record's state for Changed and the Daily Briefing, per world (slow to ask one at a time).
function unchanged(s, v, listed){
  const now = s.D.visitNow([...s.permits.values()].map(p => ({p, findings: s.found.get(p.record_id) || []})), s.ctx)[v.id];
  return !now ? 'not compared' : now.why ? now.why : listed.filter(p => (s.found.get(p.record_id) || []).some(f => f.destination === v.id) && !now.n[p.record_id]).map(p => p.record_id + ': its state is not kept')[0] || '';
}

// Every view against every check. made: the worlds; gives {view: {n, results: {capability: problem or ''}}}.
function conform(made){
  const out = {};
  for (const s of made) for (const v of s.D.REVIEW_TYPES) {
    const listed = s.records.filter(p => s.D.permitInReviewType(p, v.id));
    if (!listed.length) continue;
    const at = out[v.id] = out[v.id] || {n: 0, results: {}};
    at.n += listed.length;
    const note = (id, why) => { if (why !== null && (!(id in at.results) || (why && !at.results[id]))) at.results[id] = why; };
    for (const p of listed) { const x = surfaces(s, v, p); for (const id of Object.keys(CHECKS)) { let why; try { why = CHECKS[id](x); } catch (e) { why = 'broke: ' + e.message; } note(id, why ? p.record_id + ': ' + why : why); } }
    // Listed for its workflow alone, without a task (Site Plan): its step, too.
    for (const p of s.records.filter(p => !listed.includes(p) && s.D.searchAllWithoutTask(v, p))) { const why = CHECKS.action(surfaces(s, v, p)); note('action', why ? p.record_id + ': ' + why : why); }
    note('duplicates', new Set(listed.map(p => p.record_id.toUpperCase())).size === listed.length ? '' : 'a record is listed twice');
    for (const again of s.twice || []) { const y = again.records && again.records.filter(p => again.D.permitInReviewType(p, v.id)); if (y && y.map(p => p.record_id).sort().join() !== listed.map(p => p.record_id).sort().join()) note('duplicates', 'a repeated answer changes the list'); }
    if (v.track && s.D.visitViews().some(w => w.id === v.id)) note('changes', unchanged(s, v, listed));
  }
  return out;
}
// Each world, and the same with every row of one answer given twice (or refused whole).
function worlds(names, inject){
  return (names || Object.keys(W.WORLDS)).map(n => {
    const s = W.world(n, inject);
    s.twice = W.WORLDS[n][1].map(([id]) => { try { return W.world(n, inject, null, (t, of) => of === id ? t.replace(/<Details\b[^>]*\/>/g, '$&$&') : t); } catch (e) { return {refused: e.message}; } });
    return s;
  });
}

// Does a reference name a test that is there? Titles may hold escaped quotes.
const files = new Map();
const between = (text, i) => text.slice(i).split(/\n *(?:await )?(?:test|scenario)\(/)[0];      // one test, to where the next begins
function resolves(ref, body){
  const at = ref.indexOf('::'), file = ref.slice(0, at), title = ref.slice(at + 2);
  if (at < 0 || !title) return false;
  if (!files.has(file)) files.set(file, fs.existsSync(path.resolve(root, file)) ? read(file).replace(/\\(['"])/g, '$1') : '');
  // A test that is skipped or still to do proves nothing.
  const text = files.get(file), off = /\b(skip|todo)\b/i;
  if (/\.py$/.test(file)) { const i = text.indexOf('def ' + title); return i >= 0 && !/@unittest\.skip/.test(text.slice(0, i).split('\n').slice(-4).join('\n')); }
  return ['"', "'", '`'].some(q => {
    const i = text.indexOf('(' + q + title);
    if (i < 0 || !/(^|[^.\w])(test|scenario)$/.test(text.slice(Math.max(0, i - 40), i))) return false;
    if (body) body.text = between(text, i);
    const rest = text.slice(i + 1 + title.length);          // the options stand between the title and the function
    return !off.test((/^[^\n]*?[^\\]['"`],\s*(\{[^}]*\})/.exec(rest) || ['', ''])[1]);
  });
}

// The matrix, and everything wrong with it. views, sections: what the page
// registers; register: VIEW_COVERAGE.json; decided: views with decision cases.
// A cell is what was found, never what was written down: C only for a check
// that compared at least one record here and found nothing, S only for a test
// that says which views it had. R (a test about it, this view not established)
// proves nothing: a cell with R alone is a problem.
function matrix(views, sections, register, decided, results){
  const problems = [], rows = [], reasons = [], ids = register.capabilities.map(c => c.id), known = ids.concat();
  known.filter((id, i) => known.indexOf(id) !== i).forEach(id => problems.push(id + ' is there twice'));
  Object.keys(CHECKS).concat('duplicates', 'changes').filter(id => !ids.includes(id)).forEach(id => problems.push('the check ' + id + ' belongs to no capability'));
  views.filter(v => !(results[v] || {}).n).forEach(v => problems.push(v + ': no synthetic record is in this view; add its answer to tests/js/view-worlds.js'));
  const why = text => { let i = reasons.indexOf(text); if (i < 0) i = reasons.push(text) - 1; return i + 1; };
  const lists = (register.lists || '').split(' ').filter(Boolean);
  lists.filter(v => !views.includes(v)).forEach(v => problems.push('lists names ' + v + ', which is no view'));
  // {test: its views}, each of which must say so when it runs.
  const holds = c => Object.entries(c.held || {}).map(([ref, said]) => {
    const body = {text: ''}, on = said === 'every' ? lists : said.split(' ');
    if (!resolves(ref, body)) { problems.push('no such test: ' + ref); return []; }
    if (!/\bheld\(/.test(body.text) || !new RegExp('[\'" ]' + c.id + '[\'" ]').test(body.text)) { problems.push(ref + ': it does not say which views it had for ' + c.id + ' (held in tests/js/view-worlds.js)'); return []; }
    on.filter(v => !views.includes(v)).forEach(v => problems.push(c.id + ': held names ' + v + ', which is no view'));
    return on;
  }).flat();
  const refs = list => { (list || []).filter(r => !resolves(r)).forEach(r => problems.push('no such test: ' + r)); return (list || []).length; };
  for (const c of register.capabilities) {
    const row = {id: c.id, name: c.name, asks: c.asks, cells: {}};
    for (const part of ['not_applicable', 'gaps']) Object.keys(c[part] || {}).filter(v => !views.includes(v)).forEach(v => problems.push(c.id + ': ' + part + ' names ' + v + ', which is no view'));
    const named = refs(c.evidence), shared = holds(c);
    for (const v of views) {
      const no = (c.not_applicable || {})[v], gap = (c.gaps || {})[v], ran = ((results[v] || {}).results || {})[c.id];
      if (no && gap) problems.push(v + ' ' + c.id + ': not applicable and a gap');
      if (gap && ran === '') problems.push(v + ' ' + c.id + ': the gap is closed; take it out of docs/VIEW_COVERAGE.json');
      if (ran && !gap && !no) problems.push(v + ' ' + c.id + ': ' + ran);
      const cell = (ran === '' ? 'C' : '') + (c.decided && decided.includes(v) ? 'D' : '') + (shared.includes(v) ? 'S' : ''), only = !cell && named ? 'R' : '';
      if (!no && !gap && !cell) problems.push(v + ' ' + c.id + (only ? ': a test is named, but it does not say that it had this view' : ': no evidence') + '. Add a test and name it in docs/VIEW_COVERAGE.json, or say there why the view does not have it');
      row.cells[v] = no ? 'n/a ' + why(no) : gap ? 'GAP ' + why(gap) : cell + (named ? 'R' : '');
    }
    for (const s of sections) {
      const e = (register.sections[s] || {})[c.id];
      if (!e || !e.length) problems.push(s + ' ' + c.id + ': no evidence and no reason');
      const own = ((register.own_tests || {})[s] || '').split(' ').filter(Boolean);
      if (Array.isArray(e)) e.filter(r => !own.some(o => r.startsWith(o))).forEach(r => problems.push(s + ' ' + c.id + ': ' + r + ' is no test of this page alone (own_tests)'));
      row.cells[s] = typeof e === 'string' ? 'n/a ' + why(e) : refs(e) ? 'T' : '';
    }
    rows.push(row);
  }
  Object.keys(register.sections).filter(s => !sections.includes(s)).forEach(s => problems.push(s + ' is no section of the page'));
  for (const s of sections) Object.keys(register.sections[s] || {}).filter(id => !ids.includes(id)).forEach(id => problems.push(s + ': ' + id + ' is no capability'));
  return {rows, reasons, problems: Array.from(new Set(problems))};
}

function markdown(m, views, sections, results, labels){
  const all = views.concat(sections), line = cells => '| ' + cells.join(' | ') + ' |';
  return ['# What is proven for every view', '',
    '<!-- Made by node tools/view_coverage.cjs --write. Do not edit: change docs/VIEW_COVERAGE.json or the tests. -->', '',
    'Direct: **C** compared now on the synthetic records the view lists (`tools/view_coverage.cjs`), **D** hand-written decision cases',
    '([DECISION_COVERAGE.json](DECISION_COVERAGE.json)), **T** a test of that page alone. Shared and verified: **S** a test of many views that',
    'fails unless it had this one. Referenced: **R** a test about it ([VIEW_COVERAGE.json](VIEW_COVERAGE.json)) that does not say it had this',
    'view; it proves nothing alone. **n/a** the view does not have it, **GAP** it is missing; the number names the reason below. A view that',
    'only declares something has no letter for it. To add a view, see [ADDING_A_VIEW.md](ADDING_A_VIEW.md).', '',
    line(['Capability'].concat(all.map(v => '`' + v + '`'))), line(['---'].concat(all.map(() => '---'))),
    line(['Records compared'].concat(all.map(v => (results[v] || {}).n || ''))),
    ...m.rows.map(r => line([r.name].concat(all.map(v => r.cells[v])))), '', '## Reasons', '', ...m.reasons.map((r, i) => (i + 1) + '. ' + r), '',
    '## What each asks', '', ...m.rows.map(r => '- **' + r.name + '**: ' + r.asks), '', '## Views', '', ...all.map(v => '- `' + v + '`: ' + labels[v]), ''].join('\n');
}

// The page's own list of views; Inspections and the Action Center register a layout of their own.
function collect(inject){
  const made = worlds(null, inject), D = made[0].D, register = JSON.parse(read('docs/VIEW_COVERAGE.json'));
  const views = Array.from(D.REVIEW_TYPES, v => v.id), labels = Object.fromEntries(Array.from(D.REVIEW_TYPES, v => [v.id, v.queueLabel || v.label])), sections = [];
  for (const name of fs.readdirSync(path.join(root, 'src/js')).sort()) for (const m of read('src/js/' + name).matchAll(/registerLayoutSection\(\{\s*id:\s*"([^"]+)",\s*label:\s*"([^"]+)"/g)) { sections.push(m[1]); labels[m[1]] = m[2] + ' (a page of its own)'; }
  const decided = JSON.parse(read('docs/DECISION_COVERAGE.json')).phases.flatMap(p => p.views), results = conform(made), m = matrix(views, sections, register, decided, results);
  const broken = D.viewDeclarationProblems ? Array.from(D.REVIEW_TYPES).flatMap(v => Array.from(D.viewDeclarationProblems(v), w => v.id + ': ' + w)) : [];
  return {views, sections, register, decided, results, problems: broken.concat(m.problems), text: markdown(m, views, sections, results, labels)};
}
module.exports = {CHECKS, conform, worlds, surfaces, resolves, matrix, markdown, collect};

if (require.main === module) {
  const r = collect(), file = path.join(root, 'docs/VIEW_COVERAGE.md'), old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
  if (process.argv.includes('--write')) fs.writeFileSync(file, r.text);
  else if (process.argv.includes('--check')) { if (old !== r.text) r.problems.push('docs/VIEW_COVERAGE.md is old: run node tools/view_coverage.cjs --write'); }
  else console.log(r.text);
  r.problems.forEach(p => console.error('PROBLEM ' + p));
  console.error(r.views.length + ' views and ' + r.sections.length + ' sections, ' + r.register.capabilities.length + ' capabilities: ' + (r.problems.length ? r.problems.length + ' problems' : 'nothing missing'));
  process.exitCode = r.problems.length ? 1 : 0;
}
