"use strict";
const {load} = require("./harness");
const test = require("node:test");
const assert = require("node:assert/strict");

function withStudio(view, rule, body) {
  const item = {view, rule, body, name:"New choice", subject:"Review {record}", id:"fixture"};
  return load({}, "ALL_EMAIL_TEMPLATES.push.apply(ALL_EMAIL_TEMPLATES,projectEmailTemplates("+JSON.stringify(item)+"));");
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

test("The Studio has the dashboard's views, filters and messages of today", () => {
  const {written, STUDIO}=require("../../tools/make_email_places.cjs"), html=require("fs").readFileSync(STUDIO,"utf8");
  assert.ok(written(html)===html,"run node tools/make_email_places.cjs");
});

// By hand: which permit each filter lists. The browser scenario "Template
// Studio: a filter's message" compares every filter with the list itself.
test("A message for one filter is offered on that filter's records only", () => {
  const offered=(view,rule,make)=>{
    const d=withStudio(view,rule,"Hello"), records=new Map();
    const p=make(d,records);
    return Array.from(d.REVIEW_TYPES).map(v=>v.id).filter(rt=>d.emailChoices(rt,p).some(t=>t.id.indexOf("studio_fixture")===0));
  };
  const plan=(status,by)=>d=>{
    const p=d.makePermit("BLD-2099-00101");
    d.mergeRow(p,{RECORD_ID:p.record_id,PlanReview_STATUS:status,PlanReview_ACTION_BY_NAME_FML:by||""});
    return p;
  };
  const back=plan("Additional Info Required","Pat Example");
  assert.deepEqual(offered("plan","card_applicant",back),["plan"]);
  assert.deepEqual(offered("plan","card_inline",back),[]);
  assert.deepEqual(offered("plan","card_ready",back),[]);
  assert.deepEqual(offered("plan","queue_applicant",back),["plan"]);
  assert.deepEqual(offered("zon","card_applicant",back),[],"its Zoning review is another task");
  assert.deepEqual(offered("plan","no_such_rule",back),[]);
  const intake=item=>(d,records)=>{
    d.mergeIntakeRows(records,[Object.assign({RecordID:"BLD-2099-90001",RecordStatus:"Online Submittal"},item)]);
    return [...records.values()][0];
  };
  assert.deepEqual(offered("intake","card_review",intake({})),["intake"]);
  assert.deepEqual(offered("intake","card_inline",intake({})),[],"no building permit is linked");
  assert.deepEqual(offered("intake","queue_unassigned",intake({})),["intake"]);
  assert.deepEqual(offered("intake","queue_unassigned",intake({AssignedTo:"Sam Test"})),[]);
  // The Studio and its checker name the same three views.
  assert.equal([...load().templateViews("all_reviews")].join(),"plan,zon,sign");
  // A place of several views: only where the record is listed.
  assert.deepEqual(offered("all_issue","manual",intake({})),["intake"]);
  assert.deepEqual(offered("all_bcr","manual",intake({})),["intake"]);
  assert.deepEqual(offered("all_issued","manual",intake({})),[]);
  assert.deepEqual(offered("all_bcr","manual",back),["plan"]);
  assert.deepEqual(offered("all_reviews","manual",back),["plan"]);
});

test("A dashboard message sent back unchanged from the Studio reads the same, and an edited one takes its place", () => {
  const {shipped}=require("../../tools/make_email_places.cjs"), items=shipped().templates;
  const d=load(), withItems=list=>d.withProjectTemplates(d.EMAIL_TEMPLATES,list);
  const p=d.makePermit("BLD-2099-00104");
  d.mergeRow(p,{RECORD_ID:p.record_id,ADDR_LINE:"10 Example",DESCRIPTION:"Test work",BALANCE_DUE:"18"});
  p.has_hist=true;p.has_itk=true;p.itk_item={balance:18};
  const written=[...d.EMAIL_TEMPLATES].filter(t=>t.wording&&!t.unavailable);
  assert.equal(JSON.stringify(written.map(t=>t.id)),JSON.stringify(["in_line","reminder","historic_instructions","intake_in_line"]));
  written.forEach(t=>{
    const item=items.find(x=>x.id==="dash_"+t.id), now=[...withItems([item])];
    const mine=now.filter(x=>x.id.indexOf("studio_dash_"+t.id)===0);
    assert.ok(mine.length&&!now.some(x=>x.id===t.id),t.id+" is replaced");
    mine.forEach(m=>{assert.equal(m.editor(p),t.editor(p),t.id);assert.equal(m.subjectFn(p),t.subjectFn(p),t.id);
      assert.equal(m.longMessage,t.longMessage);assert.equal(m.rule||"",t.rule||"");});
    assert.equal(now.indexOf(mine[0]),[...d.EMAIL_TEMPLATES].indexOf(t),t.id+" keeps its place");
  });
  // Historic has no Blank Email today; with its message narrowed or its record
  // in conflict, a person can still write one.
  assert.ok(![...d.EMAIL_TEMPLATES].some(x=>x.id==="hist_blank"));
  const hist=items.find(x=>x.id==="dash_historic_instructions");
  [hist,{...hist,rule:"card_applicant"}].forEach(item=>{
    const now=[...withItems([item])], blank=now.filter(x=>x.scope==="hist"&&!x.wording&&x.id==="hist_blank");
    assert.equal(blank.length,1);assert.equal(blank[0].label,"Blank Email");
  });
  assert.ok(![...withItems([])].some(x=>x.id==="hist_blank"));
  // Wording for a disabled message, or a message moved to other records, never becomes the suggested one.
  const approved=items.find(x=>x.id==="dash_approved");
  assert.equal(approved.body,"");
  [{...approved,body:"Your plans are approved."},{...items.find(x=>x.id==="dash_in_line"),rule:"manual"}].forEach(item=>{
    const now=[...withItems([item])], at=now.findIndex(x=>x.id.indexOf("studio_"+item.id)===0);
    assert.ok(at>now.findIndex(x=>x.id==="main_blank"),item.id);
    assert.ok(!now.some(x=>x.id===item.id.slice(5)));
  });
  // The online payment sentence belongs to the wording it came with.
  const other=d.projectEmailTemplates({...items.find(x=>x.id==="dash_in_line"),id:"copy"})[0];
  assert.match(other.editor(p),/Balance due: \$18/);
  assert.doesNotMatch(other.editor(p),/online account/);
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
  assert.doesNotMatch(t.editor(p),/Balance Due:/);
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
    assert.equal(say({itk_item:{filed:filed}},scope),"01/05/2099",scope+": from Online Intake");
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
