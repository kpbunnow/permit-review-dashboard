"use strict";
const test=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./harness');
function domain(rt='hist') {
  const D=load({document:{readyState:'loading',addEventListener(){},querySelector(){return {value:rt};}}});
  D.STATE.today=new Date(2026,10,20);
  return D;
}
test('Historic missing dates share intake fallback in permit and task metrics',()=>{
  const D=domain();const p=D.makePermit('BLDRES-2026-88000');
  D.mergeHistoricRow(p,{cell10:'2026-01-02',cell11:'Landmark Reviewer',cell12:'Revision Received',cell15:'Local Reviewer',cell16:'Revision Received'});
  D.STATE.permits=[p];const tasks=D.reviewTasks(p,'hist');
  assert.ok(tasks.every(t=>t.days>30));
  const m=D.collectMetrics('hist');
  assert.equal(m.oursRed,1);
  assert.equal(m.byReviewer['Landmark Reviewer'].red,1);
  assert.equal(m.byReviewer['Local Reviewer'].red,1);
});
test('Historic blockers skip completed Building and identify pending Zoning',()=>{
  const D=domain();const p=D.makePermit('BLDRES-2026-88001');
  D.mergeRow(p,{PlanReview_STATUS:'Approved',ZoningReview_STATUS:'Assigned for Review'});
  D.mergeHistoricRow(p,{cell16:'Approved'});D.STATE.permits=[p];
  assert.deepEqual(Array.from(D.blockingReviews(p,'hist')),['Zoning: Under Review']);
  assert.equal(D.collectMetrics('hist').doneBlockedBy['Zoning: Under Review'],undefined);
  // A finished-only Historic record leaves this work list; another pending
  // Historic task keeps it, with the approved task available as context.
  D.mergeHistoricRow(p,{cell11:'Example Landmark',cell12:'Assigned for Review',cell15:'Example Historic',cell16:'Approved'});
  assert.equal(D.collectMetrics('hist').byReviewer['Example Historic'].done,1);
});
test('additional task tracks use registered policies without HTML or new selectors',()=>{
  const D=domain('fire');
  D.REVIEW_TRACKS.fire={name:'Fire',others:[],tasks:[{id:'fire',prefix:'fire',present:'has_fire',label:'Fire Review'}],statusCategories:{inspected:['Needs Review','Revision Received']},ageThresholds:[{cat:'Needs Review',warn:1,alert:2}]};
  D.REVIEW_TYPES.push({id:'fire',label:'Fire',track:'fire',requires:['hasfire'],excludes:[]});
  const p=D.makePermit('TEST-2026-1');Object.assign(p,{has_fire:true,fire_status:'Inspected',fire_reviewer:'Test Reviewer',fire_comments:'Sprinkler layout missing',intake_date:new Date(2026,10,2)});
  D.STATE.permits=[p];assert.equal(D.permitInReviewType(p,'fire'),true);
  assert.equal(D.collectMetrics('fire').byReviewer['Test Reviewer'].red,1);
  const html=D.renderOneRecord(p);
  assert.match(html,/data-hasfire="1"/);
  assert.match(html,/data-search="[^"]*sprinkler layout missing/);
  assert.match(html,/t-fire/);
  assert.match(html,/Fire Review/);
  // Fixed fields do not imply their names/person were already indexed by
  // the legacy Plan/Zoning/Historic record fields. This actor is displayed
  // without becoming a known assignee, and must still be searchable.
  const search=D.buildSearchBlob(p,[],[]);
  assert.match(search,/fire review/);
  assert.match(search,/test reviewer/);
  assert.deepEqual(Array.from(D.permitCategories(p)),['Needs Review']);
});
test('an unassigned secondary task is counted and missing ages remain unknown',()=>{
  const D=domain();const p=D.makePermit('TEST-2026-1');
  D.mergeHistoricRow(p,{cell11:'Assigned Reviewer',cell12:'Revision Received',cell16:'Assigned for Review'});
  D.STATE.permits=[p];assert.equal(D.collectMetrics('hist').unassigned,1);
  assert.equal(D.taskColour(D.reviewTasks(p,'hist')[0]),'unknown');
});

test('queue shortcuts use task ownership and do not call missing dates overdue',()=>{
  const D=domain();
  const p=D.makePermit('BLDRES-2026-88003');
  D.mergeRow(p,{PlanReview_STATUS:'Assigned for Review',PlanReview_ACTION_BY_NAME_FML:'Pat Reviewer'});
  let t=D.reviewTasks(p,'plan')[0];
  assert.equal(D.taskMatchesQueue(t,'mine','Pat Reviewer'),true);
  assert.equal(D.taskMatchesQueue(t,'mine',''),false);
  assert.equal(D.taskMatchesQueue(t,'unassigned',''),false);
  assert.equal(D.taskMatchesQueue(t,'overdue',''),false);
  t.rev=''; assert.equal(D.taskMatchesQueue(t,'unassigned',''),true);
  t.cat='Revisions Needed'; assert.equal(D.taskMatchesQueue(t,'applicant',''),true);
  assert.equal(D.taskMatchesQueue(t,'unassigned',''),false);
});
test('6.31: unassigned work has its own drillable row in the reviewer table, after named reviewers',()=>{
  const D=domain();const a=D.makePermit('BLDRES-2026-88001'),b=D.makePermit('BLDRES-2026-88002');
  D.mergeHistoricRow(a,{cell10:'2026-01-02',cell11:'Landmark Reviewer',cell12:'Revision Received'});
  D.mergeHistoricRow(b,{cell10:'2026-01-02',cell12:'Revision Received'});
  D.STATE.permits=[a,b];
  const m=D.collectMetrics('hist');
  assert.equal(m.byReviewer[''].ours,1);
  assert.equal(m.byReviewer[''].items.ours[0].id,'BLDRES-2026-88002');
  const html=D.metricsHtml(m,'hist');
  assert.ok(html.indexOf('Landmark Reviewer')<html.indexOf('Unassigned / not reported'));
  assert.match(html,/data-rev="" data-bucket="ours"/);
});
