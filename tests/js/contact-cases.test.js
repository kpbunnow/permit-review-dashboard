"use strict";
// DV8 decision verification, page stages: the contacts of Issued Permits and
// Certificate Of Occupancy. The answers the real queries return for the
// synthetic cases (tests/fixtures/contact_answers.json;
// tools/make_contact_cases.py, checked by tests/test_contact_cases.py) go
// through the page's readers and its own combine (combineReports, every
// source in REPORT_SOURCES order). Each permit's whole contact panel must be
// what was written by hand: names, roles, phones and addresses, in order,
// and nobody else's. Rows are shuffled per seed. "steps" are refreshes of
// one page; a "late" step's answers also arrive after the next step's. Unchanged
// answers, more late ones and when the page is drawn again are in
// contact-returns.test.js; the open dialog is in tools/smoke/issuance.cjs.
// Replay: CONTACT_CASE=K04 CONTACT_CASE_SEED=7 node --test tests/js/contact-cases.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const fixture = n => JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures', n), 'utf8'));
const DOC = fixture('contact_cases.json'), ANSWERS = fixture('contact_answers.json');
const ONLY = process.env.CONTACT_CASE || '';
const CASES = DOC.cases.filter(c => !ONLY || c.id === ONLY);
const SEEDS = [0, 1, 2, 3, 4, 5].concat(process.env.CONTACT_CASE_SEED ? [Number(process.env.CONTACT_CASE_SEED)] : []);
const TODAY = new Date(2099, 2, 18, 9, 0, 0);
const SOURCES = {issued: 'issued', issued_contacts: 'issuedContacts', certificates: 'certificates',
  certificate_contacts: 'certificateContacts'};

// view: the open view, which decides what the page advises (D-35).
function domain(view = 'plan') {
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector() { return {value: view}; }}});
  D.STATE.today = new Date(TODAY);
  return D;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Permits in another order; one permit's own rows keep theirs, as the query's
// ORDER BY gives them.
function shuffled(text, seed) {
  if (!seed || text === null) return text;
  const r = rng(seed), lines = text.split('\n'), groups = new Map();
  lines.filter(l => l.startsWith('<Details ')).forEach(l => {
    const id = l.match(/RecordID="([^"]*)"/)[1];
    groups.set(id, (groups.get(id) || []).concat([l]));
  });
  const order = Array.from(groups.values());
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const rows = order.flat();
  return lines.map(l => l.startsWith('<Details ') ? rows.shift() : l).join('\n');
}
// One load or refresh. A failed read keeps the source's last good answer.
// asked: when the answers were asked for and their reads started; how: a step's kept and file (D-48).
const minute = n => TODAY.getTime() + n * 60000;
function refresh(D, answers, seed, asked = 0, load = asked, how = {}) {
  const kept = how.kept === undefined || how.kept === null ? null : minute(how.kept);
  Object.entries(SOURCES).forEach(([name, id], i) => {
    if ((how.failed || []).includes(name)) D.REPORT_SOURCES[id].error = new Error('not read');
    if (answers[name] === null) return;
    Object.assign(D.REPORT_SOURCES[id], {error: null, at: new Date(minute(load)), readAt: how.file ? 0 : D.answerReadAt(kept || minute(asked), null, null), readSeq: how.file ? null : load + 1,
      snapshot: D.REPORT_SOURCES[id].parse(shuffled(answers[name], seed && seed + i), 'test')});
  });
  const data = D.combineReports();
  D.STATE.byId = data.permits;
  D.STATE.permits = Array.from(data.permits.values());
  return data;
}

// Every entry of a panel section as the panel shows it, in order.
const section = bucket => Object.values(bucket).map(c => [c[0], c[1] || '', c[2] || '']);
// What a panel without a contact says (D-35), by the state the cases name.
const SAYS = {none: /^No contact on file$/, failed: /^Contacts could not be loaded\. Refresh Data to try again\.$/,
  stale: /^Contacts could not be refreshed\. The copy from .+ has no contact for this permit\. Refresh Data to try again\.$/,
  unsure: /^The (Issued Permits|Certificate Of Occupancy) list could not be refreshed\. Contacts cannot be confirmed\. Refresh Data to try again\.$/};
const wanted = list => list.map(s => [s.roles && s.roles.length ? s.name + ' (' + s.roles.join(', ') + ')' : s.name, s.phone, s.email]);
const addresses = (D, p) => Array.from(new Set([].concat(...Object.values(p.contacts).concat(Object.values(p.designers))
  .map(c => Array.from(D.splitEmails(c[2]))))));
const marks = text => (text.toLowerCase().match(/k\d\d/g) || []).map(m => m.toUpperCase());

// The first difference between a permit and its hand-written expectation.
function problem(D, p, id, e) {
  if (!e.lists.length) return p ? 'reader: ' + id + ' is listed' : null;
  if (!p) return 'reader: ' + id + ' is missing';
  const lists = [p.has_isd && 'issued', p.has_cof && 'co'].filter(Boolean);
  if (JSON.stringify(lists) !== JSON.stringify(e.lists)) return 'lists: ' + id + ' ' + lists;
  for (const [name, bucket] of [['contacts', p.contacts], ['application', p.designers]]) {
    // any_order: the query's ORDER BY leaves these entries tied.
    const order = list => e.any_order ? list.slice().sort() : list;
    if (JSON.stringify(order(section(bucket))) !== JSON.stringify(order(wanted(e[name])))) return name + ': ' + id + ' ' + JSON.stringify(section(bucket));
  }
  const usable = addresses(D, p);
  if (JSON.stringify(usable.slice().sort()) !== JSON.stringify(Object.keys(e.draft.as).sort())) return 'recipients: ' + id + ' ' + JSON.stringify(usable);
  const foreign = usable.filter(a => !marks(a).includes(id));
  return foreign.length ? 'foreign: ' + id + ' offers ' + foreign : null;
}
function compare(D, permits, cases) {
  for (const c of cases) {
    // K18 carries K01's ids under another agency; its own number is listed nowhere.
    const found = problem(D, permits.get(c.record), c.id, c.expect);
    if (found) return found + ' (' + c.title + ')';
  }
  return null;
}

test('DV8: every permit shows exactly its hand-written contacts, whole, for every seed', () => {
  for (const seed of SEEDS) {
    const D = domain(), data = refresh(D, ANSWERS.cases, seed);
    assert.equal(compare(D, data.permits, CASES), null, 'stage above, seed ' + seed + '; replay: CONTACT_CASE_SEED=' + seed);
    if (!ONLY) assert.deepEqual(Array.from(data.permits.keys()).sort(),
      DOC.cases.filter(c => c.expect.lists.length).map(c => c.record).sort(), 'the contacts never add a permit');
  }
});

test('DV8: the same answers merged again give the same contacts', () => {
  const D = domain();
  refresh(D, ANSWERS.cases, 0);
  assert.equal(compare(D, refresh(D, {issued: null, issued_contacts: null, certificates: null, certificate_contacts: null}, 0).permits, CASES), null);
});

test('DV8: an answer whose rows arrive out of order still lists the primary professional first', () => {
  if (ONLY) return;
  const backwards = text => { const rows = text.split('\n').filter(l => l.startsWith('<Details '));
    return text.split('\n').map(l => l.startsWith('<Details ') ? rows.pop() : l).join('\n'); };
  const D = domain(), data = refresh(D, Object.assign({}, ANSWERS.cases, {issued_contacts: backwards(ANSWERS.cases.issued_contacts),
    certificate_contacts: backwards(ANSWERS.cases.certificate_contacts)}), 0);
  // Permits whose entries each have their own place in the order.
  assert.equal(compare(D, data.permits, DOC.cases.filter(c => ['K01', 'K02', 'K15'].includes(c.id))), null);
});

test('DV8: the plain mail link holds exactly the addresses chosen, percent-encoded', () => {
  const D = domain();
  for (const c of CASES.filter(x => x.expect.draft.to.length)) {
    const to = c.expect.draft.to, url = D.buildComposeUrl(to, 'Permit', 'Text');
    assert.deepEqual(url.slice('mailto:'.length).split('?')[0].split(D.CONFIG.EMAIL_SEPARATOR).map(decodeURIComponent), to, c.id);
    assert.ok(!/[?&](cc|bcc)=/i.test(url), c.id);
  }
});

test('DV8: two permits that exchange a contact are both reported, though every count is unchanged', () => {
  if (ONLY) return;
  const swap = text => text.replace(/sam\.k0[12]@/g, m => m === 'sam.k01@' ? 'sam.k02@' : 'sam.k01@');
  // In one view's answer only, then the other's, then both.
  for (const swapped of [['issued_contacts'], ['certificate_contacts'], ['issued_contacts', 'certificate_contacts']]) {
    const D = domain(), answers = Object.assign({}, ANSWERS.cases);
    refresh(D, answers, 0);
    // Read last, so it is the one shown (D-48).
    const wrong = {issued: null, issued_contacts: null, certificates: null, certificate_contacts: null};
    swapped.forEach(name => { wrong[name] = swap(answers[name]); });
    const data = refresh(D, wrong, 0, 1);
    for (const id of ['K01', 'K02']) assert.match(compare(D, data.permits, DOC.cases.filter(c => c.id === id)), new RegExp('^contacts: ' + id), swapped + '');
    assert.equal(compare(D, data.permits, DOC.cases.filter(c => !['K01', 'K02'].includes(c.id))), null, swapped + '');
  }
});

test('DV8: after each refresh every permit shows its hand-written contacts, and the end equals a clean load', () => {
  if (ONLY) return;
  for (const plan of DOC.steps) {
    const D = domain('issued');
    plan.steps.forEach((s, i) => {
      const where = plan.id + ' step ' + i + ' (' + s.title + ')';
      const data = refresh(D, ANSWERS[plan.id + '/' + i], 0, s.asked, i, s);
      assert.deepEqual(Array.from(data.permits.keys()).sort(), Object.keys(s.expect).sort(), where);
      for (const [record, e] of Object.entries(s.expect)) {
        const p = data.permits.get(record), id = 'K' + record.slice(-2), says = s.says[record];
        // kept: the other view's people stay, in doubt: an answer read after a list
        // that failed cannot say that they are gone.
        assert.equal(!says || says === 'kept', !!Object.keys(p.contacts).length, where + ' ' + id);
        if (says === 'kept') assert.match(D.contactNote(p, new Date(minute(i + 1))), SAYS.unsure, where + ' ' + id);
        else if (says) {
          const now = new Date(minute(i + 1)), panel = D.renderContactPanel(p, [], []);
          assert.match(D.contactNote(p, now), SAYS[says], where + ' ' + id);
          assert.equal(/No contact on file/.test(panel), says === 'none', where + ' ' + id + ' panel');
          assert.equal(/class="cbtn"/.test(D.renderOneRecord(p)), says !== 'none', where + ' ' + id + ' row');
        }
        if (e !== 'unknown') { assert.equal(problem(D, p, id, e), null, where); continue; }
        // Never read: no contact may be claimed, and the source is not current.
        assert.deepEqual([section(p.contacts), section(p.designers)], [[], []], where);
        for (const source of ['issuedContacts', 'certificateContacts']) {
          assert.equal(data.reports[source].ok, false, where);
          assert.notEqual(D.sourceCoverage(source, data.reports[source], TODAY, data.reports).current, true, where + ' ' + source);
        }
      }
    });
    // Only a step that read everything can be compared with a clean load.
    const last = plan.steps.length - 1, clean = domain();
    if (plan.steps[last].read.length < 4 || plan.steps[last].failed.length) continue;
    const fresh = refresh(clean, ANSWERS[plan.id + '/' + last], 0);
    for (const [record, e] of Object.entries(plan.steps[last].expect))
      assert.equal(problem(clean, fresh.permits.get(record), 'K' + record.slice(-2), e), null, plan.id + ' clean load');
  }
});

// D-48: the newest answer that covers a permit is the only one shown.
const NONE = {issued: null, issued_contacts: null, certificates: null, certificate_contacts: null};
const K20 = 'BLDNRC-2099-00020';
test('DV8: contacts that arrive before their own list speak for that list once it arrives', () => {
  const D = domain(), before = ANSWERS['joins-a-list-whose-contacts-fail/0'], after = ANSWERS['issued-refresh-removed/1'];
  refresh(D, before, 0, 0);
  // Issued Permits gains K20, whose contact is removed: first the contacts...
  let data = refresh(D, Object.assign({}, NONE, {issued_contacts: after.issued_contacts}), 0, 1);
  assert.equal(section(data.permits.get(K20).contacts).length, 1);
  // ...then the list of the same load.
  data = refresh(D, Object.assign({}, NONE, {issued: after.issued}), 0, 1);
  assert.deepEqual(section(data.permits.get(K20).contacts), []);
});

test('DV8: two answers read at the same moment give one fixed result, whichever arrives first', () => {
  const older = ANSWERS['issued-refresh-changed/0'], newer = ANSWERS['issued-refresh-changed/1'];
  const all = ANSWERS['issued-refresh-changed/0'];
  for (const first of ['issued_contacts', 'certificate_contacts']) {
    const D = domain(), second = first === 'issued_contacts' ? 'certificate_contacts' : 'issued_contacts';
    const say = {issued_contacts: newer.issued_contacts, certificate_contacts: older.certificate_contacts};
    refresh(D, Object.assign({}, all, {issued_contacts: null, certificate_contacts: null}), 0, 0);
    refresh(D, Object.assign({}, NONE, {[first]: say[first]}), 0, 0);
    const data = refresh(D, Object.assign({}, NONE, {[second]: say[second]}), 0, 0);
    assert.deepEqual(section(data.permits.get(K20).contacts).map(c => c[2]), ['newpat.k20@example.com'], first + ' first');
  }
});

test('DV8: contacts from any other report stay, whichever contact answer is newer', () => {
  const D = domain();
  const own = {parse: D.REPORT_SOURCES.main.parse, merge: D.REPORT_SOURCES.main.merge};
  D.REPORT_SOURCES.main.snapshot = [];
  D.REPORT_SOURCES.main.merge = permits => {
    const p = D.makePermit(K20); permits.set(K20, p);
    D.addContact(p.contacts, 'Lee Placeholder', '(608) 555-0199', 'lee.k20@example.com');
    return {rows: 1, skipped: 0};
  };
  refresh(D, ANSWERS['issued-refresh-changed/0'], 0, 0);
  const data = refresh(D, ANSWERS['issued-refresh-changed/1'], 0, 1);
  assert.deepEqual(section(data.permits.get(K20).contacts).map(c => c[2]), ['lee.k20@example.com', 'newpat.k20@example.com']);
  Object.assign(D.REPORT_SOURCES.main, own);
});

// The page's own loader: each answer is held until the test lets it go.
function loader() {
  const held = {}, clock = {now: TODAY.getTime()};
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } static now() { return clock.now; } }
  const D = load({Date: Clock, AbortController,
    fetch: (url, _, started = String(clock.now)) => new Promise(done => { held[url] = text => done({ok: true, status: 200, text: async () => text,
      headers: {get: h => h === 'X-Dashboard-Read-Started' ? started : null}}); })},
    'paintAvailableReports = function(){}; scheduleReportPaint = function(){}; reviewType = function(){ return "plan"; }; _fileSeq = 1;');
  D.STATE.today = new Date(TODAY);
  const url = name => D.REPORT_SOURCES[SOURCES[name]].url;
  return {D, clock, ask: (seq, names) => D.loadReports(seq, names.map(n => SOURCES[n])),
    take: () => Object.assign({}, held),                          // the requests asked so far
    answer: async (name, text, from = held) => { from[url(name)](text); for (let i = 0; i < 20; i++) await null; },
    k20: () => section(D.combineReports().permits.get(K20).contacts).map(c => c[2])};
}
const BOTH = ['issued', 'issued_contacts', 'certificates', 'certificate_contacts'];
async function openBoth(page, answers) {
  page.ask(1, BOTH);
  for (const name of BOTH) await page.answer(name, answers[name]);
}

test('DV8: an answer asked for before a Refresh and arriving after it does not win', async () => {
  const page = loader(), before = ANSWERS['issued-refresh-changed/0'], after = ANSWERS['issued-refresh-changed/1'];
  await openBoth(page, before);
  page.clock.now += 60000; page.ask(2, ['certificates', 'certificate_contacts']);
  page.clock.now += 1000; page.ask(3, ['issued', 'issued_contacts']);
  page.clock.now += 1000;
  for (const name of ['issued', 'issued_contacts']) await page.answer(name, after[name]);
  assert.deepEqual(page.k20(), ['newpat.k20@example.com']);
  page.clock.now += 60000;
  for (const name of ['certificates', 'certificate_contacts']) await page.answer(name, before[name]);
  assert.deepEqual(page.k20(), ['newpat.k20@example.com']);
});

// The steps marked "late": both were asked for, the later one answers first.
test('DV8: the answers of an earlier request for the same reports, arriving after the later one\'s, change nothing', async () => {
  let ran = 0;
  for (const plan of DOC.steps) for (const [i, step] of plan.steps.entries()) {
    if (!step.late) continue;
    const page = loader(), old = ANSWERS[plan.id + '/' + i], fresh = ANSWERS[plan.id + '/' + (i + 1)];
    page.ask(1, BOTH); const earlier = page.take();
    page.clock.now += 60000; page.ask(2, BOTH);
    for (const name of BOTH) await page.answer(name, fresh[name]);
    const want = plan.steps[i + 1].expect[K20].contacts.map(c => c.email);
    assert.deepEqual(page.k20(), want, plan.id);
    for (const name of BOTH) await page.answer(name, old[name], earlier);
    assert.deepEqual(page.k20(), want, plan.id + ': after the late answers');
    assert.notDeepEqual(step.expect[K20].contacts.map(c => c.email), want, 'the late answers name somebody else');
    ran++;
  }
  assert.ok(ran);
});

test('DV8: a downloaded file of old contacts, loaded after both views, does not win', async () => {
  const page = loader(), D = page.D, now = ANSWERS['changed-address/1'], old = ANSWERS['changed-address/0'];
  await openBoth(page, now);
  page.clock.now += 60000;
  D.commitFileReports([{report: 'issuedContacts', snapshot: D.parseIssuedContactsXml(old.issued_contacts), filename: 'old.xml'}], 1);
  assert.equal(D.REPORT_SOURCES.issuedContacts.source, 'file');
  assert.deepEqual(page.k20(), ['newpat.k20@example.com']);
});

test('DV8: an answer is as new as the start of its read, and never newer when that is not known', () => {
  const D = domain(), started = Date.UTC(2099, 2, 18, 15, 0, 0, 400), ended = new Date(started + 7600);
  assert.equal(D.answerReadAt(started, ended, 7600), started);
  // An older server: the end in whole seconds, and how long it took.
  assert.equal(D.answerReadAt(null, new Date(Math.floor((started + 7700) / 1000) * 1000), 7700), started - 100);
  assert.equal(D.answerReadAt(null, ended, null), 0);
  assert.equal(D.answerReadAt(null, null, null), 0);
});

test('DV8: an answer of another source is refused', () => {
  const D = domain();
  assert.throws(() => D.parseIssuedContactsXml(ANSWERS.cases.certificate_contacts));
  assert.throws(() => D.parseCertificateContactsXml(ANSWERS.cases.issued_contacts));
  assert.throws(() => D.parseIssuedContactsXml(ANSWERS.cases.issued_contacts.replace(/ Kind="contact"/, '')), /no RecordID, Kind or SortOrder/);
});

// D-36: one person in several roles, by hand. Rows: kind, role, business, name, phone, email.
test('D-36: one person shows every role once, and nothing else about the entry changes', () => {
  const row = (kind, type, business, name, phone, email, sort) => ({RecordID: K20, Kind: kind, ContactType: type, Business: business,
    Name: name, Phone: phone, Email: email, SortOrder: String(sort || (kind === 'professional' ? 1 : kind === 'contact' ? 3 : 9))});
  const phone = '608-555-0160', mail = 'pat.k20@example.com', seen = '(608) 555-0160';
  const pro = (...a) => row('professional', ...a), rec = (...a) => row('contact', ...a), app = (...a) => row('application', ...a);
  for (const [what, rows, contacts, application] of [
    ['both roles', [pro('Contractor', '', 'Pat Example', phone, mail), rec('Applicant', '', 'Pat Example', phone, mail)], [['Pat Example (Contractor, Applicant)', seen, mail]]],
    ['three roles, one of them twice', [rec('Owner', '', 'Pat Example', phone, mail), rec('Applicant', '', 'Pat Example', phone, mail), rec('OWNER', '', 'Pat Example', phone, mail), rec('Tenant', '', 'Pat Example', phone, mail)],
      [['Pat Example (Owner, Applicant, Tenant)', seen, mail]]],
    ['no address', [pro('Contractor', '', 'Pat Example', phone, ''), rec('Applicant', '', 'PAT EXAMPLE', phone, '')], [['Pat Example (Contractor, Applicant)', seen, '']]],
    ['no name at all', [pro('Contractor', '', '', phone, mail), rec('Applicant', '', '', phone, mail), rec('Owner', '', '', phone, mail)], [['Contractor, Applicant, Owner', seen, mail]]],
    ['no name and no role at first', [rec('', '', '', phone, ''), rec('Contractor', '', '', phone, ''), rec('Applicant', '', '', phone, ''), rec('contractor', '', '', phone, '')], [['Contractor, Applicant', seen, '']]],
    ['no role at first, a name', [rec('', '', 'Pat Example', phone, ''), rec('Contractor', '', 'Pat Example', phone, ''), rec('Applicant', '', 'Pat Example', phone, '')], [['Pat Example (Contractor, Applicant)', seen, '']]],
    ['roles alone first, then the same address with a name', [rec('Owner', '', '', phone, mail), rec('Contractor', '', '', phone, mail), rec('Owner', '', 'Pat Example', phone, mail)],
      [['Pat Example (Owner, Contractor)', seen, mail]]],
    ['the first row has no role', [rec('', 'Example (Madison)', '', phone, mail), rec('Applicant', 'Example (Madison)', '', phone, mail)], [['Example (Madison) (Applicant)', seen, mail]]],
    ['a role with brackets', [pro('Contractor (GC)', '', 'Pat Example', phone, mail), rec('Applicant', '', 'Pat Example', phone, mail), rec('Owner', '', 'Pat Example', phone, mail)],
      [['Pat Example (Contractor (GC), Applicant, Owner)', seen, mail]]],
    ['two people keep their own roles', [pro('Contractor', '', 'Pat Example', phone, mail), pro('Architect', '', 'Sam Test', '608-555-0162', 'sam.k20@example.com'), rec('Applicant', '', 'Sam Test', '608-555-0162', 'sam.k20@example.com')],
      [['Pat Example (Contractor)', seen, mail], ['Sam Test (Architect, Applicant)', '(608) 555-0162', 'sam.k20@example.com']]],
    ['same phone, two addresses: the role goes to its own', [rec('Applicant', '', 'Pat Example', phone, mail), rec('Owner', '', 'Pat Example', phone, 'office.k20@example.com'), rec('Tenant', '', 'Pat Example', phone, 'office.k20@example.com')],
      [['Pat Example (Applicant)', seen, mail], ['Pat Example (Owner, Tenant)', seen, 'office.k20@example.com']]],
    ['same address, two phones: the role goes to its own', [rec('Applicant', '', 'Pat Example', phone, mail), rec('Owner', '', 'Pat Example', '608-555-0161', mail), rec('Tenant', '', 'Pat Example', '608-555-0161', mail)],
      [['Pat Example (Applicant)', seen, mail], ['Pat Example (Owner, Tenant)', '(608) 555-0161', mail]]],
    ['same phone, no address, two names: the role goes to its own', [rec('Applicant', '', 'Pat Example', phone, ''), rec('Owner', '', 'Sam Test', phone, ''), rec('Tenant', '', 'Sam Test', phone, '')],
      [['Pat Example (Applicant)', seen, ''], ['Sam Test (Owner, Tenant)', seen, '']]],
    ['the application contact gives no role and stays one entry', [pro('Contractor', '', 'Pat Example', phone, mail), app('Applicant', '', 'Pat Example', phone, mail)], [['Pat Example (Contractor)', seen, mail]], []]
  ]) for (const [flag, merge] of [['has_isd', 'mergeIssuedContactRows'], ['has_cof', 'mergeCertificateContactRows']]) {
    const D = domain(), p = D.makePermit(K20);
    p[flag] = true;
    D[merge](new Map([[K20, p]]), rows);
    assert.deepEqual([section(p.contacts), section(p.designers)], [contacts, application || []], what + ', ' + flag);
  }
});

test('D-36: a role added to a contact another report also has goes when Accela changes it', () => {
  const contact = role => ({RecordID: K20, Kind: 'contact', ContactType: role, Name: 'Pat Example', Phone: '608-555-0160', Email: 'pat.k20@example.com', SortOrder: '3'});
  for (const [list, contacts] of [['issued', 'issuedContacts'], ['certificates', 'certificateContacts']]) {
    const D = domain(), from = ANSWERS['issued-refresh-changed/0'], main = D.makePermit(K20);
    D.addContact(main.contacts, 'Pat Example', '(608) 555-0160', 'pat.k20@example.com');
    D.REPORT_SOURCES.main.snapshot = {permits: new Map([[K20, main]]), total: 1, skipped: 0};
    D.REPORT_SOURCES[list].snapshot = D.REPORT_SOURCES[list].parse(from[list], 'test');
    for (const role of ['Applicant', 'Owner']) {
      D.REPORT_SOURCES[contacts].snapshot = [contact(role)];
      assert.deepEqual(section(D.combineReports().permits.get(K20).contacts).map(c => c[0]), ['Pat Example (' + role + ')'], contacts);
    }
    assert.deepEqual(section(main.contacts).map(c => c[0]), ['Pat Example'], 'the report\'s own copy');
  }
});

// 7.53 lets Permit Issuance name people too; intake and Historic always did.
test('No report writes into the active workflow report\'s own contacts: what it added goes with it', () => {
  const PAT = {name: 'Pat Example', phone: '608-555-0160', mail: 'pat.k20@example.com'};
  const online = (ns, tag, more) => (type, who) => '<Report xmlns="' + ns + '" Name="' + ns + '"><' + tag + '><Details_Collection><Details RecordID="' + K20 +
    '" RecordGroup="Permitting" RecordType="Building" ' + more + ' ProfType="' + type + '" ProfName="' + who.name + '" ProfPhone="' + who.phone + '" ProfEmail="' + who.mail + '" /></Details_Collection></' + tag + '></Report>';
  const kinds = {issuance: online('DashboardPermitIssuance', 'Issuance', 'Active="Y" Complete="N" Task="Permit Issuance" ProcessId="1" StepId="2"'),
    intake: online('DashboardOnlineIntake', 'Intake', 'FiledDate="2099-03-16T00:00:00" RecordStatus="Online Submittal"')};
  for (const [id, body] of Object.entries(kinds)) {
    const D = domain(), main = D.makePermit(K20);
    D.addContact(main.contacts, PAT.name, '(608) 555-0160', PAT.mail);
    D.REPORT_SOURCES.main.snapshot = {permits: new Map([[K20, main]]), total: 1, skipped: 0};
    const names = (type, who) => { D.REPORT_SOURCES[id].snapshot = D.REPORT_SOURCES[id].parse(body(type, who), 'test'); return section(D.combineReports().permits.get(K20).contacts).map(x => x[0]); };
    // Issuance adds nobody to a permit the active workflow report lists (D-74).
    const role = r => id === 'issuance' ? ['Pat Example'] : ['Pat Example (' + r + ')'], sam = {name: 'Sam Test', phone: '608-555-0162', mail: 'sam.k20@example.com'};
    assert.deepEqual(names('Owner', PAT), role('Owner'), id);
    assert.deepEqual(names('Contractor', PAT), role('Contractor'), id + ': the earlier role is gone');
    assert.deepEqual(names('Contractor', sam), id === 'issuance' ? ['Pat Example'] : ['Pat Example', 'Sam Test (Contractor)'], id + ': another person');
    assert.deepEqual(section(main.contacts).map(x => x[0]), ['Pat Example'], id + ': the report\'s own copy');
    // V's finding on #358: a fuller name on one phone and address takes the
    // report's place (6.51), and gives it back when it goes.
    main.contacts = {}; D.addContact(main.contacts, 'Acme', '(608) 555-0160', PAT.mail);
    const bob = {name: 'Bob Example Builder', phone: PAT.phone, mail: PAT.mail};
    assert.deepEqual(names('Contractor', bob), id === 'issuance' ? ['Acme'] : ['Bob Example Builder (Contractor)'], id);
    assert.equal(names('Contractor', sam)[0], 'Acme', id + ': Bob is gone, Acme is not');
  }
});

test('D-35: a permit another report also lists says that other contacts are missing, and one on neither list is as before', () => {
  const D = domain('issued'), main = D.makePermit(K20), now = new Date(minute(5));
  D.addContact(main.contacts, 'Lee Placeholder', '(608) 555-0199', 'lee.k20@example.com');
  assert.equal(D.contactNote(main, now), '');
  assert.equal(D.contactNote(D.makePermit(K20), now), 'No contact on file');
  D.REPORT_SOURCES.main.snapshot = {permits: new Map([[K20, main]]), total: 1, skipped: 0};
  refresh(D, Object.assign({}, ANSWERS['issued-refresh-changed/0'], {issued_contacts: null, certificate_contacts: null}), 0);
  const note = () => D.contactNote(D.combineReports().permits.get(K20), now);
  D.REPORT_SOURCES.issuedContacts.loading = true;
  assert.equal(note(), 'Other contacts are still loading.');
  D.REPORT_SOURCES.issuedContacts.loading = false;
  D.REPORT_SOURCES.issuedContacts.error = new Error('not read');
  assert.equal(note(), 'Other contacts could not be loaded. Refresh Data to try again.');
  D.REPORT_SOURCES.issuedContacts.error.unsupported = true;
  assert.match(note(), /^Other contacts cannot be read by this version of the dashboard\./);
});

// The review's finding on #348: Refresh Data reads these contacts only in the views
// of their own list. Written by hand for every view the page has.
const READS = {issued: 'issued', needinsp: 'issued', nextinsp: 'issued', failinsp: 'issued', expiring: 'issued', renewal: 'issued', expired: 'issued',
  co: 'co', plan: '', zon: '', sign: '', hist: '', issue: '', intake: '', needinfo: '', intakeother: '', lu: ''};
test('D-35: in every view the advice works there, and an old copy is no remark beside the view\'s own contacts', () => {
  const view = {value: 'plan'};
  const D = load({document: {readyState: 'loading', addEventListener() {}, querySelector: () => view}});
  D.STATE.today = new Date(TODAY);
  assert.deepEqual(Object.keys(READS).sort(), Array.from(D.REVIEW_TYPES, t => t.id).sort(), 'a new view needs a line in READS');
  const main = D.makePermit(K20), S = D.REPORT_SOURCES;
  const inMain = on => { S.main.snapshot = on ? {permits: new Map([[K20, main]]), total: 1, skipped: 0} : null; };
  const now = new Date(minute(5)), late = new Date(minute(400));
  const each = (own, label, list, contacts, what) => {
    const p = D.combineReports().permits.get(K20);
    for (const id of Object.keys(READS)) { view.value = id; what(p, id, READS[id] === own, 'Open ' + label + ' and refresh data there '); }
  };
  for (const [own, label, list, contacts] of [['issued', 'Issued Permits', 'issued', 'issuedContacts'], ['co', 'Certificate Of Occupancy', 'certificates', 'certificateContacts']]) {
    const name = {issuedContacts: 'issued_contacts', certificateContacts: 'certificate_contacts'}[contacts];
    const reset = () => { for (const id of Object.values(SOURCES)) Object.assign(S[id], {snapshot: null, error: null, at: null, askedAt: null, readAt: null, readSeq: null, covers: null}); };
    reset(); inMain(false); main.contacts = {};
    refresh(D, Object.assign({}, NONE, {[list]: ANSWERS['issued-refresh-changed/0'][list]}), 0);
    const listText = ANSWERS['issued-refresh-changed/0'][list];
    // Not loaded, failed.
    each(own, label, list, contacts, (p, id, here, open) => assert.equal(D.contactNote(p, now),
      'Contacts are not loaded yet. ' + (here ? 'Refresh Data to load them.' : open + 'to load them.'), id));
    S[contacts].error = new Error('not read');
    each(own, label, list, contacts, (p, id, here, open) => assert.equal(D.contactNote(p, now),
      'Contacts could not be loaded. ' + (here ? 'Refresh Data to try again.' : open + 'to try again.'), id));
    // Loaded with a contact, long ago and then a failed refresh; first without, then with the view's own contact.
    for (const both of [false, true]) {
      reset(); main.contacts = {};
      if (both) D.addContact(main.contacts, 'Lee Placeholder', '(608) 555-0199', 'lee.k20@example.com');
      inMain(both);
      refresh(D, Object.assign({}, NONE, {[list]: listText, [name]: ANSWERS['issued-refresh-changed/0'][name]}), 0);
      each(own, label, list, contacts, (p, id, here, open) => {
        assert.equal(D.contactNote(p, now), '', id);
        assert.equal(D.contactNote(p, late), both && !here ? '' :
          'Contacts were last loaded 7 hours ago. ' + (here ? 'Refresh Data to check again.' : open + 'to check again.'), id + ' both ' + both);
      });
      S[contacts].error = new Error('not read');
      each(own, label, list, contacts, (p, id, here, open) => { const said = D.contactNote(p, now), end = here ? 'Refresh Data to try again.' : open + 'to try again.';
        if (both && !here) assert.equal(said, '', id);
        else assert.ok(/^Contacts could not be refreshed; the copy shown is from \d+:\d\d [AP]M\. /.test(said) && said.endsWith('M. ' + end), id + ' ' + said); });
      // The copy has nobody for the permit: it never claims the contact another report gave.
      reset();
      refresh(D, Object.assign({}, NONE, {[list]: listText, [name]: ANSWERS['issued-refresh-removed/1'][name] || ANSWERS['co-refresh-removed/1'][name]}), 0);
      each(own, label, list, contacts, (p, id, here, open) => {
        assert.equal(D.contactNote(p, now), both ? '' : 'No contact on file', id);
        assert.equal(D.contactNote(p, late), both && !here ? '' : (both ? 'Other contacts were last loaded 7 hours ago, with no other contact' : 'Contacts were last loaded 7 hours ago, with no contact') +
          ' for this permit. ' + (here ? 'Refresh Data to check again.' : open + 'to check again.'), id);
      });
      // Only the list failed.
      S[list].error = new Error('not read'); S[contacts].readSeq = 9; S[contacts].covers = null;
      each(own, label, list, contacts, (p, id, here, open) => assert.equal(D.contactNote(p, now), 'The ' + label + ' list could not be refreshed. ' +
        (both ? 'Other contacts' : 'Contacts') + ' cannot be confirmed. ' + (here ? 'Refresh Data to try again.' : open + 'to try again.'), id));
    }
  }
});

// The review of 7.51: the panel and the note above the list follow one rule.
test('D-35: after a failed read, a retry or a newer format, the panel says what the note above the list says', () => {
  const plain = new Error('not read'), newer = Object.assign(new Error('newer format'), {unsupported: true});
  const says = {loading: 'are still loading.', failed: 'could not be loaded. Refresh Data to try again.', stale: 'could not be refreshed',
    unsupported: 'cannot be read by this version of the dashboard. Close and reopen the dashboard or ask for an update.'};
  // Written by hand: copy, last read, running -> what both say.
  const rows = [[false, null, true, 'loading'], [false, plain, false, 'failed'], [false, plain, true, 'loading'], [false, newer, false, 'unsupported'], [false, newer, true, 'unsupported'],
    [true, null, false, ''], [true, null, true, ''], [true, plain, false, 'stale'], [true, plain, true, 'loading'], [true, newer, false, 'unsupported'], [true, newer, true, 'unsupported']];
  const note = {loading: 'is still loading', failed: 'could not be loaded', stale: 'could not be refreshed', unsupported: 'cannot be read by this version of the dashboard'};
  for (const [view, id, list] of [['issued', 'issuedContacts', 'issued'], ['co', 'certificateContacts', 'certificates']]) for (const [copy, error, loading, want] of rows) for (const person of [true, false]) {
    const D = domain(view), from = ANSWERS[person ? 'issued-refresh-changed/0' : 'issued-refresh-removed/1'], name = view === 'issued' ? 'issued_contacts' : 'certificate_contacts';
    const body = from[name] || ANSWERS['co-refresh-removed/1'][name], where = [view, copy ? 'copy' : 'no copy', error && error.message, loading ? 'running' : '', person ? 'somebody' : 'nobody'].join(', ');
    const data = refresh(D, Object.assign({}, NONE, {[list]: ANSWERS['issued-refresh-changed/0'][list], [name]: copy ? body : null}), 0);
    Object.assign(D.REPORT_SOURCES[id], {error, loading, requested: true});
    const now = new Date(minute(2)), p = data.permits.get(K20), said = D.contactNote(p, now), some = section(p.contacts).length;
    const meta = Object.fromEntries(Object.keys(D.REPORT_SOURCES).map(x => [x, D.reportMeta(D.REPORT_SOURCES[x])]));
    const above = D.viewCompleteness(view, meta, now).filter(x => x.id === id).map(x => x.text)[0] || '';
    assert.equal(some, copy && person ? 1 : 0, where + ': the people known stay');
    assert.ok(want ? said.startsWith('Contacts ' + says[want]) : said === (some ? '' : 'No contact on file'), where + ': ' + said);
    assert.ok(want ? above.startsWith(note[want]) : above === '', where + ', above: ' + above);
  }
  // The list in a newer format: refreshing cannot help either.
  const D = domain('issued'), nobody = ANSWERS['issued-refresh-removed/1'];
  refresh(D, ANSWERS['issued-refresh-removed/0'], 0);
  const data = refresh(D, Object.assign({}, NONE, {issued_contacts: nobody.issued_contacts}), 0, 1);
  D.REPORT_SOURCES.issued.error = newer;
  for (const loading of [false, true]) { D.REPORT_SOURCES.issued.loading = loading;
    assert.equal(D.contactNote(data.permits.get(K20), new Date(minute(2))), 'The Issued Permits list cannot be read by this version of the dashboard. Contacts cannot be confirmed. Close and reopen the dashboard or ask for an update.'); }
});

test('D-35: a retry or a newer format in the open view is said for a permit the other view answers for', () => {
  const D = domain('co');
  refresh(D, ANSWERS['issued-refresh-changed/0'], 0);
  const data = refresh(D, Object.assign({}, NONE, {issued: ANSWERS['issued-refresh-removed/1'].issued, issued_contacts: ANSWERS['issued-refresh-removed/1'].issued_contacts}), 0, 1);
  const p = data.permits.get(K20), S = D.REPORT_SOURCES.certificateContacts, say = () => D.contactNote(p, new Date(minute(3)));
  S.error = new Error('not read'); S.failedAt = 9;
  assert.match(say(), /^Contacts could not be refreshed\. The copy from /);
  S.loading = true; assert.equal(say(), 'Contacts are still loading.');
  S.error.unsupported = true;
  for (const loading of [true, false]) { S.loading = loading; assert.match(say(), /^Contacts cannot be read by this version .* ask for an update\.$/); }
});

test('D-35: with trouble in both views, the open view\'s own is said, and never advice that cannot help', () => {
  const plain = () => new Error('not read'), newer = () => Object.assign(new Error('newer format'), {unsupported: true});
  const cannot = 'Contacts cannot be read by this version of the dashboard. Close and reopen the dashboard or ask for an update.';
  for (const [view, mine, other, elsewhere] of [['issued', 'issuedContacts', 'certificateContacts', 'Certificate Of Occupancy'], ['co', 'certificateContacts', 'issuedContacts', 'Issued Permits']])
    for (const copy of [false, true]) {
      const D = domain(view), S = D.REPORT_SOURCES, from = ANSWERS['issued-refresh-changed/0'];
      refresh(D, copy ? from : Object.assign({}, from, {issued_contacts: null, certificate_contacts: null}), 0);
      const say = (d = D) => d.contactNote(d.combineReports().permits.get(K20), new Date(minute(2))), where = view + ', copy ' + copy;
      S[mine].error = newer(); S[other].error = plain();
      assert.equal(say(), cannot, where + ', newer format here');
      S[mine].error = plain(); S[mine].loading = true;
      assert.equal(say(), 'Contacts are still loading.', where + ', tried again here');
      // In Building Code the advice names the view where a refresh can help.
      S[mine].loading = false; S[mine].error = newer();
      const B = domain('plan');
      refresh(B, Object.assign({}, from, {issued_contacts: null, certificate_contacts: null}), 0);
      B.REPORT_SOURCES[mine].error = newer(); B.REPORT_SOURCES[other].error = plain();
      assert.equal(say(B), 'Contacts could not be loaded. Open ' + elsewhere + ' and refresh data there to try again.', where + ', Building Code');
    }
});

test('D-35: contacts loaded long ago say when, with and without a contact', () => {
  const D = domain('issued');
  refresh(D, ANSWERS['issued-refresh-removed/1'], 0);
  refresh(D, Object.assign({}, NONE, {certificates: ANSWERS['issued-refresh-removed/0'].certificates, certificate_contacts: ANSWERS['issued-refresh-removed/0'].certificate_contacts}), 0);
  const permits = refresh(D, Object.assign({}, NONE, {issued: ANSWERS['issued-refresh-removed/1'].issued, issued_contacts: ANSWERS['issued-refresh-removed/1'].issued_contacts}), 0, 1).permits;
  const say = n => ['BLDNRC-2099-00020', 'BLDNRC-2099-00021'].map(id => D.contactNote(permits.get(id), new Date(minute(1 + n))));
  assert.deepEqual(say(239), ['No contact on file', '']);
  assert.deepEqual(say(241), ['Contacts were last loaded 4 hours ago, with no contact for this permit. Refresh Data to check again.',
    'Contacts were last loaded 4 hours ago. Refresh Data to check again.']);
});

test('D-35: no address is ticked by the page while two reports disagree about which record it is', () => {
  const D = load(), now = new Date(), live = {ok: true, loading: false, requested: true, source: 'server', freshness: 'live', via: 'database', at: now};
  D.STATE.reports = {main: live, issuance: live};
  const p = {record_id: 'BLDRES-2099-00001', contacts: {}, designers: {}};
  const before = D.autoTickDoubt(p, now);
  assert.notEqual(before, 'Sources disagree');
  assert.equal(D.autoTickDoubt(Object.assign({}, p, {iss_conflict: true}), now), 'Sources disagree');
});
