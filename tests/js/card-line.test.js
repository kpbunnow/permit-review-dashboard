"use strict";
// 5.97 card layout (staff choice "E"), made one line per record in 6.15: a
// card shows the selected view's task (person, status pill) with no
// "Assigned To:" / "Status:" words; every review on the permit is in the
// inline Full Details table. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

function domain() {
  const D = load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:'plan'};}}});
  D.STATE.today = new Date(2026, 11, 8);
  return D;
}
function permit(D, extra) {
  return Object.assign(D.makePermit('BLD-2026-0101'), {has_plan: true, plan_status: 'Under Review',
    plan_reviewer: 'Pat Reviewer', plan_status_date: new Date(2026, 11, 3),
    has_zon: true, zon_status: 'Additional Info Required', zon_reviewer: 'Alex Zoner',
    zon_status_date: new Date(2026, 11, 1), zon_comments: 'Waiting On revised <site> plan.'}, extra || {});
}
const trackHtml = (row, trk) => row.slice(row.indexOf('data-trk="' + trk + '"'), row.indexOf('</div></div>', row.indexOf('data-trk="' + trk + '"')));

test('the card line has no labels and no status date; the status is a pill', () => {
  const D = domain();
  const row = D.renderOneRecord(permit(D));
  const plan = trackHtml(row, 'plan');
  // Not a status the dashboard knows, so it claims no one's turn: grey (7.76).
  assert.match(plan, /<span class="st-pill st-stage">Under Review<\/span>/);
  assert.match(plan, /<span class="trk-name">Pat Reviewer<\/span>/);
  assert.doesNotMatch(plan, /trk-h/);                     // the view button names the task
  assert.doesNotMatch(row, /<b>(Assigned To|Status|Reviewer|Status Date):<\/b>/);
  // 6.15: each task carries its date and days, drawn only on a further task's
  // short line (the task on the record's line uses the record's date column).
  assert.match(plan, /<span class="trk-date">12\/03\/2026<\/span><span class="trk-days" title="3 business days">3<span class="visually-hidden"> business days<\/span><\/span>/);
  // Whose move it is sets the tone: the applicant's is amber.
  assert.match(trackHtml(row, 'zon'), /st-pill st-warn">Revisions Needed/);
});

test('an unassigned task says Unassigned, and the older wordings still search; that word is the Queue choice', () => {
  const D = domain();
  const p = permit(D, {plan_reviewer: '', has_zon: false});
  // Assignment is "known" only from the live task list: an active task with nobody on it.
  D.mergeTaskRows(new Map([[p.record_id, p]]), D.parseTasksXml(
    '<Report xmlns="DashboardWorkflowTasks" Name="DashboardWorkflowTasks" DashboardSource="database"><Tasks><Details_Collection>' +
    '<Details RecordID="BLD-2026-0101" ProcessId="7" StepId="8" Task="Plan Review" Active="Y" AssignedTo="" />' +
    '</Details_Collection></Tasks></Report>'));
  D.STATE.permits = [p];
  const row = D.renderOneRecord(p);
  // 6.15: a dash on the line; the words are read aloud and in the hover text.
  assert.match(trackHtml(row, 'plan'), /title="Assigned To: Unassigned"[^>]*>.*<span class="kv-none" aria-hidden="true">\u2014<\/span><span class="visually-hidden">Unassigned<\/span>/);
  assert.doesNotMatch(row, /Waiting To Be Assigned<\/span>/);
  const blob = D.buildSearchBlob(p, [], []);
  // 7.63: a permit can be in two views, so "unassigned" would list rows that do not say it.
  assert.doesNotMatch(blob, /unassigned/);
  assert.match(blob, /not yet assigned/);
  assert.match(blob, /waiting to be assigned/);
});

test('task names stay only where a view holds several tasks', () => {
  const D = domain();
  assert.equal(D.trackNamesTasks(D.REVIEW_TRACKS.plan), false);
  assert.equal(D.trackNamesTasks(D.REVIEW_TRACKS.zon), false);
  assert.equal(D.trackNamesTasks(D.REVIEW_TRACKS.iss), false);   // one Permit Issuance task per permit
  assert.equal(D.trackNamesTasks(D.REVIEW_TRACKS.hist, false), false);  // one Historic task: the view names it
  assert.equal(D.trackNamesTasks(D.REVIEW_TRACKS.hist, true), true);    // Landmark and Local Historic together
  assert.equal(D.trackNamesTasks(D.REVIEW_TRACKS.lu), true);
});

test('the Full Details window lists every review in one table, this view first and marked (6.20)', () => {
  const D = domain();
  const html = D.reviewsTableHtml(permit(D), 'zon');
  assert.doesNotMatch(html, /drawer-btn|Open in window/);   // the window opens directly now
  assert.match(html, /<th scope="col">Age<\/th>/);
  const zon = html.indexOf('>Zoning Review'), plan = html.indexOf('>Building Code Review');
  assert.ok(zon > 0 && plan > zon, 'the selected view’s review comes first');
  assert.match(html, /<tr class="rd-this" data-track="zon"><th scope="row">Zoning Review<span class="visually-hidden"> \(this view\)<\/span>/);
  assert.doesNotMatch(html.slice(plan - 40, plan), /rd-this/);
  assert.match(html, /<td data-label="Status Date">12\/01\/2026<\/td>/);           // dates live here now
  assert.match(html, /Waiting On revised &lt;site&gt; plan\./);   // comments escaped, in full
  // Without the live task list the report only knows who acted last, and says so.
  assert.match(html, /Not Reported<\/span> <span class="kv-dept">\(last action by Pat Reviewer\)/);
  assert.match(html, /class="rd-age age [^"]*" title="[^"]+">/);   // the age, its limit in the tooltip
  // The window holds the table, not one card per review.
  const win = D.drawerHtml(permit(D), 'zon');
  assert.match(win, /<table class="rd-table">/);
  assert.doesNotMatch(win, /dr-task/);
});

test('Full Details window on a permit with no open reviews says so', () => {
  const D = domain();
  const p = D.makePermit('BLD-2026-0102');
  assert.match(D.reviewsTableHtml(p, 'plan'), /No open review tasks\./);
  assert.doesNotMatch(D.reviewsTableHtml(p, 'plan'), /<table/);
});

test('Full Details window retains concurrent current owners, dates and escaping', () => {
  const D = domain(), p = permit(D), permits = new Map([[p.record_id,p]]);
  D.mergeTaskRows(permits,[
    {RecordID:p.record_id,ProcessId:'1',StepId:'2',Task:'Plan Review',Active:'Y',Complete:'N',AssignedTo:'Earlier <Reviewer>',AssignedDate:'2026-12-01T09:00:00'},
    {RecordID:p.record_id,ProcessId:'3',StepId:'2',Task:'Plan Review',Active:'Y',Complete:'N',AssignedTo:'Later Reviewer',AssignedDate:'2026-12-01T14:00:00'}
  ]);
  const html=D.reviewsTableHtml(p,'plan');
  assert.match(html,/Later Reviewer/);
  assert.match(html,/Also active:[\s\S]*Earlier &lt;Reviewer&gt;/);
  assert.match(html,/since 12\/01\/2026/);
});
