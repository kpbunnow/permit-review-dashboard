"use strict";
const {load} = require("./harness");
const test = require("node:test");
const assert = require("node:assert/strict");

function withStudio(view, rule, body) {
  const item = {view, rule, body, name:"New choice", subject:"Review {record}", id:"fixture"};
  return load({}, "ALL_EMAIL_TEMPLATES.push(projectEmailTemplate("+JSON.stringify(item)+"));");
}

test("Studio templates use one view, remain optional and require manual request details", () => {
  const d=withStudio("plan","manual","At {address}\n{request}\n{coa}");
  const p=d.makePermit("BLD-2099-00101");
  d.mergeRow(p,{RECORD_ID:p.record_id, ADDR_LINE:"10 Example", PlanReview_STATUS:"Additional Info Required"});
  const has=rt=>d.emailChoices(rt,p).find(t=>t.id==="studio_fixture");
  assert.ok(has("plan"));
  assert.ok(!has("zon"));
  assert.notEqual(d.defaultTemplate("plan",p).id,"studio_fixture");
  assert.equal(has("plan").subjectFn(p),"Review "+p.record_id);
  assert.match(has("plan").editor(p),/At 10 Example\n\[REQUEST\]\n\{coa\}/);
  assert.ok(d.emailRender(has("plan").editor(p)).invalid);
  p.identity_conflicts=["conflict"];
  assert.ok(!has("plan"));
});

test("Studio payment paragraph uses only the current Intake record", () => {
  const d=withStudio("intake","intake","Received\n\n{paymentSection}"), records=new Map();
  d.mergeIntakeRows(records,[{RecordID:"BLD-2099-90001",Address:"100 Example",Balance:"150.00",RecordStatus:"Online Submittal"}]);
  const p=[...records.values()][0], find=()=>d.emailChoices("intake",p).find(t=>t.id==="studio_fixture");
  p.balance_due="999";
  assert.match(find().editor(p),/Cost: \$150/);
  p.itk_item.balance=0;
  assert.equal(find().editor(p),"Received");
  p.itk_item.needsInfo=true;
  assert.ok(!find());
});

test("Studio fields use the record, protect missing data and leave applicant text literal", () => {
  const d=withStudio("plan","manual","{team} {phone} {historicDistrict} {designation} {work} {amount} {filed} {issued} {lastInspection} {nextInspection} {inspectionResult} {inspectionType} {recordStatus} {permitType}\n{paymentSection}");
  const p=d.makePermit("BLD-2099-00101");
  d.mergeRow(p,{RECORD_ID:p.record_id,PlanReview_STATUS:"Additional Info Required"});
  const t=d.emailChoices("plan",p).find(t=>t.id==="studio_fixture");
  assert.ok(d.emailRender(t.editor(p)).invalid);
  assert.match(t.editor(p),/\[ENTER ISSUE DATE\]/);
  assert.doesNotMatch(t.editor(p),/Balance due:/);
  Object.assign(p,{description:"{link_fake}", hist_district:"Example", hist_designation:"Landmark",
    balance_due:"18",iss_filed:new Date(2099,0,1),intake_date:new Date(2099,0,9),isd_item:{date:new Date(2099,1,1),type:"Test permit",status:"Issued",
      insp:{known:true,lastDate:new Date(2099,2,1),nextDate:new Date(2099,3,1),lastType:"Framing",lastResult:"Passed"}}});
  const text=t.editor(p);
  assert.match(text,/Example Landmark \(link_fake\) \$18 01\/01\/2099 02\/01\/2099 03\/01\/2099 04\/01\/2099 Passed Framing Issued Test permit/);
  assert.match(text,/Balance due: \$18/);
  assert.equal(d.emailRender(text).invalid,false);
  assert.ok(d.emailIssue({to:["a@example.com"],cc:[],bcc:[],subject:"[ENTER ISSUE DATE]",body:"OK"},d.emailRender("OK"),"open"));
});

// By hand, in every view: {filed} is the day the record was filed (or, for Site
// Plan, opened) as some loaded report gives it, and otherwise the placeholder.
// The page starts ages from other dates too: the Intake task's status date and
// a Zoning Letter's earliest task date (TRIAL-92).
test("The filed date of an email is a filing date or the placeholder, never the start of an age", () => {
  const d=load(), none="[ENTER FILED DATE]", task=new Date(2099,0,9), filed=new Date(2099,0,5);
  const say=(facts,scope)=>d.emailFields(Object.assign(d.makePermit("BLD-2099-00102"),{intake_date:task},facts),scope).filed;
  for(const scope of ["main","hist","lu","issuance","issued","certificates"]){
    assert.equal(say({},scope),none,scope+": only the start of the age");
    assert.equal(say({from_task_list:true},scope),none,scope+": a Zoning Letter known only from the task list");
    assert.equal(say({iss_filed:filed},scope),"01/05/2099",scope+": from Permit Issuance");
    assert.equal(say({itk_item:{filed:filed}},scope),"01/05/2099",scope+": from Online intake");
    assert.equal(say({lu_opened:filed},scope),"01/05/2099",scope+": opened, from Site Plan");
    assert.equal(say({itk_item:{filed:filed},iss_filed:filed,lu_opened:filed,identity_conflicts:[{}]},scope),none,scope+": the reports name two records");
  }
  for(const scope of ["intake","request","other"]){
    assert.equal(say({itk_item:{filed:filed}},scope),"01/05/2099",scope);
    assert.equal(say({itk_item:{filed:null},iss_filed:null},scope),none,scope+": not reported");
    assert.equal(say({itk_item:{filed:null},iss_filed:filed},scope),none,scope+": keep the intake source");
    assert.equal(say({itk_item:{filed:filed},identity_conflicts:[{}]},scope),none,scope+": conflicting records");
  }
});

test("Shipped Needs Next Inspection follow-up stays in its queue and renders its reviewed links", () => {
  let all;
  const d=load({__keep:a=>{all=a;}},"__keep(ALL_EMAIL_TEMPLATES);");
  const shipped=all.filter(t=>t.id.indexOf("studio_")===0);
  assert.equal(JSON.stringify(shipped.map(t=>[t.view,t.label])),JSON.stringify([["nextinsp","Need Inspection - Follow-up"]]));
  const p=d.makePermit("BLDRES-2099-00301"), now=new Date();
  const ago=days=>new Date(now.getTime()-days*86400000);
  Object.assign(p,{has_isd:true,address:"100 Example St",description:"Test work",
    isd_item:{date:ago(200),type:"Test permit",status:"Issued",
      insp:{known:true,done:1,lastDate:ago(60),lastType:"Framing",lastResult:"Passed"}}});
  const offered=rt=>d.emailChoices(rt,p).some(t=>t.id===shipped[0].id);
  assert.ok(offered("nextinsp"));
  assert.ok(!offered("issued"));
  assert.ok(!offered("needinsp"));
  assert.notEqual(d.defaultTemplate("nextinsp",p).id,shipped[0].id);
  assert.equal(shipped[0].subjectFn(p),"100 Example St - BLDRES-2099-00301 Inspection Needed for Project");
  const r=d.emailRender(shipped[0].editor(p));
  assert.equal(r.invalid,false);
  assert.match(r.plain,/for Test work was:\n\n\d\d\/\d\d\/\d{4}\n/);
  assert.match(r.html,/<a href="https:\/\/aca-prod\.accela\.com\/MADISON\/Default\.aspx"[^>]*>online portal<\/a>/);
  assert.match(r.html,/>Online Inspection Scheduling<\/a>/);
});

test("Last inspection notes require review and the latest matching live result", () => {
  const d = withStudio("issued","manual","{lastInspection} {inspectionType} {inspectionResult}\n{inspectionNotes}");
  const p = d.makePermit("BLD-2099-00302");
  const summary = d.issuedInspectionSummary({InspectionsDone:"2", InspectionsPending:"1",
    LastInspectionDate:"2099-02-01", LastInspectionId:"22", LastInspectionType:"Final", LastInspectionResult:"Failed"});
  Object.assign(p,{has_isd:true,isd_item:{date:new Date(2099,0,1),insp:summary}});
  const t = d.emailChoices("issued",p).find(t=>t.id==="studio_fixture");
  assert.ok(t.usesInspectionNotes);
  assert.equal(t.editor(p),"02/01/2099 Final Failed\n[ENTER LAST INSPECTION NOTES]");
  assert.ok(d.emailRender(t.editor(p)).invalid);
  const latest = {RecordID:p.record_id, InspectionDate:"2099-02-01T16:30:00", InspectionId:"22",
    InspectionType:"Final", Result:"Failed", ResultComment:"Recheck <door>\r\n{coa}"};
  const first = {...latest,InspectionId:"25",InspectionDate:"2099-02-01T09:15:00",ResultComment:"Earlier"};
  const entry = {source:"server",freshness:"live",rows:[first, latest]};
  const notes = d.emailInspectionNotes(p,summary,entry);
  assert.equal(notes,"Recheck <door>\n(coa)");
  assert.equal(d.emailRender(notes).html, "Recheck &lt;door&gt;<br>(coa)");
  for (const change of [{InspectionId:"27"},{ResultComment:""},{Result:"Passed"},{InspectionType:"Other"},
    {RecordID:"BLD-2099-00303"},{InspectionDate:"2099-02-02"}]) {
    assert.equal(d.emailInspectionNotes(p,summary,{...entry,rows:[first,{...latest,...change}]}),"");
  }
  for (const change of [{source:"file"},{freshness:"unknown"},{nextCursor:"next"},{rows:[latest,latest]}]) {
    assert.equal(d.emailInspectionNotes(p,summary,{...entry,...change}),"");
  }
  for (const change of [{known:false},{done:0},{lastId:""}]) {
    assert.equal(d.emailInspectionNotes(p,{...summary,...change},entry),"");
  }
});
