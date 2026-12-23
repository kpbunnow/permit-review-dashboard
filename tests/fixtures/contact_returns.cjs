"use strict";
// Returning to a view (TRIAL-73, DV8): Issued permits and Certificate of
// Occupancy both list K20 and K21, and each has its own contact answer. The
// newest answer that covers a permit is the one shown (D-48). Written by hand
// from that rule and read by tests/js/contact-returns.test.js and
// tools/smoke/issuance.cjs. Synthetic values only.
//
// Every case is run in both directions: A is the view returned to, B the
// other one, which was opened last, so B's answer is newest at the start.
//   A, B      lists: the permits on the view's list; contacts: its rows
//   start     what the page shows before the steps
//   steps     read: the view whose two reports are read. list and contacts:
//             "same" (unchanged, 204), "fail" (502), or a new answer (200).
//             redraws: how often the whole page may be drawn again.
//             shows: every person of both permits, in order.
const K = 'BLDNRC-2099-00020', M = 'BLDNRC-2099-00021';
// A person: role, name, phone, email and, if not a plain record contact, more
// (kind, business). An application contact's role is not
// shown: it has its own heading.
const row = (type, name, phone, email, more) => Object.assign({kind: 'contact', type, name, phone, email}, more);
// The line of the panel a person must become.
const line = (type, name, phone, email, more) => [(more && more.business ? more.business + ' \u00b7 ' : '') + name + (type && !(more && more.kind === 'application') ? ' (' + type + ')' : ''),
  '(608) ' + phone.slice(4), email];
const PAT = ['Applicant', 'Pat Example', '608-555-0160', 'pat.k20@example.com'];
const PAT_MOVED = ['Applicant', 'Pat Example', '608-555-0160', 'newpat.k20@example.com'];
const PAT_OWNER = ['Owner', 'Pat Example', '608-555-0160', 'pat.k20@example.com'];
const PAT_RENAMED = ['Applicant', 'Pat Placeholder', '608-555-0160', 'pat.k20@example.com'];
const PAT_PHONE = ['Applicant', 'Pat Example', '608-555-0161', 'pat.k20@example.com'];
const SAM = ['Applicant', 'Sam Test', '608-555-0162', 'sam.k20@example.com'];
const PAT_FIRM = PAT.concat([{business: 'Example Builders'}]);
const PAT_FORM = ['Applicant', 'Pat Example', '608-555-0160', 'pat.k20@example.com', {kind: 'application', sort: 9}];
const PAT_PRO = PAT.concat([{kind: 'professional', sort: 1}]);
const LEE = ['Applicant', 'Lee Placeholder', '608-555-0164', 'lee.k20@example.com'];
const MAX = ['Applicant', 'Max Example', '608-555-0163', 'max.k21@example.com'];
const MAX_MOVED = ['Applicant', 'Max Example', '608-555-0163', 'newmax.k21@example.com'];
const people = (k, m) => ({[K]: k, [M]: m});
const view = (k, m, lists = [K, M]) => ({lists, contacts: people(k, m)});
const back = {read: 'A', list: 'same', contacts: 'same'};
const CASES = [
  {id: '1', title: 'the same people', A: view([PAT], [MAX]), B: view([PAT], [MAX]),
    steps: [{...back, redraws: 0, shows: people([PAT], [MAX])}]},
  {id: '2', title: 'another address', A: view([PAT], [MAX]), B: view([PAT_MOVED], [MAX]),
    steps: [{...back, redraws: 1, shows: people([PAT], [MAX])}]},
  // Two people, and only the first differs: every person is compared, not one.
  {id: '2-first', title: 'another address for the first of two people', A: view([PAT_MOVED, SAM], [MAX]), B: view([PAT, SAM], [MAX]),
    steps: [{...back, redraws: 1, shows: people([PAT_MOVED, SAM], [MAX])}]},
  {id: '3-role', title: 'the same person in another role', A: view([PAT_OWNER], [MAX]), B: view([PAT], [MAX]),
    steps: [{...back, redraws: 1, shows: people([PAT_OWNER], [MAX])}]},
  {id: '3-name', title: 'the same address under another name', A: view([PAT_RENAMED], [MAX]), B: view([PAT], [MAX]),
    steps: [{...back, redraws: 1, shows: people([PAT_RENAMED], [MAX])}]},
  {id: '3-phone', title: 'the same person with another phone number', A: view([PAT_PHONE], [MAX]), B: view([PAT], [MAX]),
    steps: [{...back, redraws: 1, shows: people([PAT_PHONE], [MAX])}]},
  {id: '3-business', title: 'the same person with a business name', A: view([PAT_FIRM], [MAX]), B: view([PAT], [MAX]),
    steps: [{...back, redraws: 1, shows: people([PAT_FIRM], [MAX])}]},
  // Two people whose rows come the other way round, but are filed in the same
  // order: the professional is first on the page either way.
  {id: '4-filed', title: 'the same people, their rows in another order', A: view([SAM, PAT_PRO], [MAX]), B: view([PAT_PRO, SAM], [MAX]),
    steps: [{...back, redraws: 0, shows: people([PAT_PRO, SAM], [MAX])}]},
  {id: '3-section', title: 'the same person as the application contact', A: view([SAM, PAT_FORM], [MAX]), B: view([SAM, PAT], [MAX]),
    steps: [{...back, redraws: 1, shows: people([SAM, PAT_FORM], [MAX])}]},
  {id: '4', title: 'the same people in another order', A: view([SAM, LEE, PAT], [MAX]), B: view([PAT, SAM, LEE], [MAX]),
    steps: [{...back, redraws: 1, shows: people([SAM, LEE, PAT], [MAX])}]},
  {id: '5', title: 'the other answer has nobody', A: view([], [MAX]), B: view([PAT], [MAX]),
    steps: [{...back, redraws: 1, shows: people([], [MAX])}]},
  {id: '6', title: 'the other answer has somebody, this one nobody', A: view([PAT], [MAX]), B: view([], [MAX]),
    steps: [{...back, redraws: 1, shows: people([PAT], [MAX])}]},
  {id: '7', title: 'neither answer has anybody', A: view([], [MAX]), B: view([], [MAX]),
    steps: [{...back, redraws: 0, shows: people([], [MAX])}]},
  {id: '8', title: 'the contacts cannot be read', A: view([PAT_MOVED], [MAX]), B: view([PAT], [MAX]),
    steps: [{...back, contacts: 'fail', redraws: 0, shows: people([PAT], [MAX])},
      {...back, list: 'fail', contacts: 'fail', redraws: 0, shows: people([PAT], [MAX])}]},
  {id: '9-same', title: 'the list cannot be read, the same people', A: view([PAT], [MAX]), B: view([PAT], [MAX]),
    steps: [{...back, list: 'fail', redraws: 0, shows: people([PAT], [MAX])}]},
  {id: '9-other', title: 'the list cannot be read, other people', A: view([PAT_MOVED], [MAX]), B: view([PAT], [MAX]),
    steps: [{...back, list: 'fail', redraws: 1, shows: people([PAT_MOVED], [MAX])}]},
  {id: '10', title: 'only the other shared permit differs', A: view([PAT], [MAX_MOVED]), B: view([PAT], [MAX]),
    steps: [{...back, redraws: 1, shows: people([PAT], [MAX_MOVED])}]},
  // B's contacts name K21 although its list does not: K21 is not shared.
  {id: '11', title: 'a permit on one list only has other people', A: view([PAT], [MAX]), B: view([PAT], [MAX_MOVED], [K]),
    steps: [{...back, redraws: 0, shows: people([PAT], [MAX])}]},
  {id: '12', title: 'no permit on both lists', A: view([PAT], [], [K]), B: view([], [MAX], [M]),
    steps: [{...back, redraws: 0, shows: people([PAT], [MAX])}]},
  {id: '13', title: 'a Refresh in the open view', A: view([PAT_MOVED], [MAX]), B: view([PAT], [MAX]),
    steps: [{...back, read: 'B', redraws: 0, shows: people([PAT], [MAX])}]},
  // Skipping one redraw must not hide the next one.
  {id: '14', title: 'an equal answer, then one that differs', A: view([PAT], [MAX]), B: view([PAT], [MAX]),
    steps: [{...back, redraws: 0, shows: people([PAT], [MAX])},
      {read: 'B', list: 'same', contacts: people([PAT_MOVED], [MAX]), redraws: 1, shows: people([PAT_MOVED], [MAX])},
      {...back, redraws: 1, shows: people([PAT], [MAX])},
      {...back, redraws: 0, shows: people([PAT], [MAX])},
      {...back, read: 'B', redraws: 1, shows: people([PAT_MOVED], [MAX])}]},
  // Which permits an answer covers can change although no body does: A lists
  // K20 from the second step, but its contacts are read with that list only in
  // the last, and have nobody for K20.
  {id: '14-covers', title: 'an equal answer, then one that covers another permit',
    A: view([], [MAX], [M]), B: view([PAT], [MAX]),
    steps: [{...back, redraws: 0, shows: people([PAT], [MAX])},
      {read: 'A', list: [K, M], contacts: 'fail', redraws: 1, shows: people([PAT], [MAX])},
      {...back, redraws: 1, shows: people([], [MAX])}]},
  {id: '14-covers-later', title: 'an equal answer, B again, then one that covers another permit',
    A: view([], [MAX], [M]), B: view([PAT], [MAX]),
    steps: [{...back, redraws: 0, shows: people([PAT], [MAX])},
      {read: 'A', list: [K, M], contacts: 'fail', redraws: 1, shows: people([PAT], [MAX])},
      // B is newest again and the same is shown; only then does A cover K20.
      {...back, read: 'B', redraws: 0, shows: people([PAT], [MAX])},
      {...back, redraws: 1, shows: people([], [MAX])}]},
  {id: '15', title: 'a changed answer', A: view([PAT], [MAX]), B: view([PAT], [MAX]),
    steps: [{read: 'A', list: 'same', contacts: people([PAT_MOVED], [MAX]), redraws: 1, shows: people([PAT_MOVED], [MAX])}]}
];

// The two views: which reports each reads.
const VIEWS = {
  issued: {list: 'issued', contacts: 'issued_contacts', ids: ['issued', 'issuedContacts']},
  co: {list: 'certificates', contacts: 'certificate_contacts', ids: ['certificates', 'certificateContacts']}
};
const DIRECTIONS = [{A: 'co', B: 'issued'}, {A: 'issued', B: 'co'}];
// What B opened last shows; a permit only A lists shows A's people.
const start = c => people(c.B.lists.includes(K) ? c.B.contacts[K] : c.A.contacts[K],
  c.B.lists.includes(M) ? c.B.contacts[M] : c.A.contacts[M]);

// The answers, in the shape the server writes (contact_answers.json).
const attr = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function contactsXml(name, contacts) {
  const space = {issued_contacts: 'DashboardIssuedContacts', certificate_contacts: 'DashboardCertificateContacts'}[name];
  const rows = Object.keys(contacts).flatMap(id => contacts[id].map(c => { const r = row(...c);
    return '<Details RecordID="' + id + '" Kind="' + r.kind + '" ContactType="' + attr(r.type) + '" Name="' + attr(r.name) +
      '"' + (r.business ? ' Business="' + attr(r.business) + '"' : '') + ' Phone="' + attr(r.phone) + '" Email="' + attr(r.email) + '" SortOrder="' + (r.sort || 3) + '" />'; }));
  return '<Report xmlns="' + space + '" Name="' + space + '" DashboardSource="database"><Contacts><Details_Collection>\n' +
    rows.join('\n') + '\n</Details_Collection></Contacts></Report>';
}
function listXml(name, ids) {
  const issued = name === 'issued', space = issued ? 'DashboardIssuedPermits' : 'DashboardCertificates', tag = issued ? 'Issued' : 'Certificates';
  const own = issued ? 'RecordGroup="Permitting" Balance="0"' : 'FeeState="NONE" FeePaid="N" CoTaskStatus="" CoTaskActive="Y" ' +
    'CoTaskStart="2099-02-16T00:00:00" CoTaskStartFrom="P" CoTaskReopened="N" FireTask="N" FireApproved="N"';
  const rows = ids.map(id => '<Details RecordID="' + id + '" IssuedDate="2099-02-16T00:00:00" Status="Issued" RecordType="Building" ' +
    'RecordSubType="New Construction" RecordCategory="Construction" Description="Synthetic contact case" AccelaID1="99CON" AccelaID2="00000" ' +
    'AccelaID3="' + id.slice(-5) + '" ' + own + ' />');
  return '<Report xmlns="' + space + '" Name="' + space + '" DashboardSource="database"><' + tag + '><Details_Collection>\n' +
    rows.join('\n') + '\n</Details_Collection></' + tag + '></Report>';
}
// Step answers by report name: a body, "same" or "fail".
function stepAnswers(view, step) {
  const v = VIEWS[view], text = (what, make) => what === 'same' || what === 'fail' ? what : make(what);
  return {[v.list]: text(step.list, ids => listXml(v.list, ids)), [v.contacts]: text(step.contacts, c => contactsXml(v.contacts, c))};
}
const openAnswers = (view, side) => stepAnswers(view, {list: side.lists, contacts: side.contacts});

module.exports = {K, M, PAT, PAT_MOVED, SAM, LEE, MAX, people, view, CASES, VIEWS, DIRECTIONS, line, start, contactsXml, listXml, stepAnswers, openAnswers};
