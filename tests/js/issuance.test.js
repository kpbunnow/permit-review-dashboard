"use strict";
// Roadmap C1 (5.72): the Issuance view's "Ready to issue" rule. A $0
// balance is not enough: fees assessed but not invoiced, holds, other open
// tasks, unreported evidence or out-of-date data each prevent the claim.
// Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

function domain(current) {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 8);
  D.STATE.reports = {issuance: current === false
    ? {ok: true, loading: false, requested: true, at: new Date(), source: 'file'}
    : {ok: true, loading: false, requested: true, at: new Date(), source: 'server'}};
  return D;
}
function xml(rows) {
  return '<Report xmlns="DashboardPermitIssuance" Name="DashboardPermitIssuance" DashboardSource="database"><Issuance><Details_Collection>' +
    rows.map(r => '<Details ' + Object.entries(r).map(([k, v]) => k + '="' + v + '"').join(' ') + ' />').join('') +
    '</Details_Collection></Issuance></Report>';
}
const READY = {RecordID: 'BLD-2026-0101', ProcessId: '5', StepId: '9', Task: 'Permit Issuance', Status: 'Ready',
  StatusDate: '2026-12-01T00:00:00', AssignedTo: 'Counter Staff', Balance: '0.00', TotalFee: '250.00', TotalPaid: '250.00',
  FeeItems: '3', FeeNew: '0', FeeNewAmount: '0.00', Holds: '0', OtherOpenCount: '0', Address: '1 EXAMPLE ST'};
function task(D, row) {
  const permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([row])));
  const p = permits.get(row.RecordID);
  D.STATE.permits = [p];
  return Array.from(D.reviewTasks(p, 'iss'))[0];
}

test('ready only with $0, every fee invoiced, no holds, nothing else open and current data', () => {
  const t = task(domain(), READY);
  assert.equal(t.cat, 'Permit Ready To Issue');
  assert.equal(t.sub, 'Ready to issue');
  assert.match(t.comments, /Confirm in Accela/);
  assert.equal(t.rev, 'Counter Staff');
});

test('a $0 balance with fees not yet invoiced needs verification', () => {
  const t = task(domain(), Object.assign({}, READY, {FeeNew: '2', FeeNewAmount: '1500.00'}));
  assert.equal(t.cat, 'Needs Review');
  assert.equal(t.sub, 'Needs verification');
  assert.match(t.comments, /2 fees assessed but not invoiced \(\$1,500\.00\)/);
});

test('a balance due and nothing else is the applicant\'s move', () => {
  const t = task(domain(), Object.assign({}, READY, {Balance: '75.5'}));
  assert.equal(t.cat, 'Revisions Needed');
  assert.equal(t.sub, 'Balance due');
  assert.match(t.comments, /Balance due \$75\.50/);
  // ...but with a hold as well, staff must look.
  assert.equal(task(domain(), Object.assign({}, READY, {Balance: '75.5', Holds: '1'})).sub, 'Needs verification');
});

test('unreported evidence is never read as zero', () => {
  const t = task(domain(), Object.assign({}, READY, {Balance: '', FeeNew: ''}));
  assert.equal(t.sub, 'Needs verification');
  assert.match(t.comments, /Balance not reported/);
  assert.match(t.comments, /Fee invoicing not reported/);
  const open = task(domain(), Object.assign({}, READY, {OtherOpenCount: '1', OtherOpen: 'Fire Review'}));
  assert.match(open.comments, /Still open: Fire Review/);
  assert.equal(open.sub, 'Needs verification');
});

test('a downloaded or out-of-date copy cannot say ready', () => {
  const t = task(domain(false), READY);
  assert.equal(t.sub, 'Needs verification');
  assert.match(t.comments, /not current/);
});

test('the queue adds permits only it lists, and the task list attaches to them', () => {
  const D = domain();
  const permits = new Map();
  D.mergeIssuanceRows(permits, D.parseIssuanceXml(xml([READY, READY])));
  const p = permits.get('BLD-2026-0101');
  assert.equal(p.iss_tasks.length, 1);              // a repeated row is one task
  assert.equal(p.has_iss, true);
  assert.equal(p.address, '1 EXAMPLE ST');
  assert.throws(() => D.parseIssuanceXml('<Report xmlns="DashboardWorkflowTasks"/>'), /not the dashboard's issuance queue/);
});
