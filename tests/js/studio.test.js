"use strict";
const {load} = require("./harness");
const test = require("node:test");
const assert = require("node:assert/strict");

function withStudio(view, rule, body) {
  const item = {view, rule, body, name:"New choice", subject:"Review {record}", id:"fixture"};
  return load({}, "ALL_EMAIL_TEMPLATES.push.apply(ALL_EMAIL_TEMPLATES,projectEmailTemplates(["+JSON.stringify(item)+"]));");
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

// 7.72 (D-105): the maintainer's own list, and nothing else but Blank Email.
const MINE = {sign:"t1798909540-3583012345-3465924615", failed:"t1045880718-2407861241-756656747", ready:"t1981350196-1855480435-1981996322",
  balance:"t1539278124-1947755201-1687790868", none:"t2908644225-200826344-2939056660",
  expiring:"t731976645-933553606-3365337118", historic:"dash_historic_instructions", next:"t3444419229-1180161514-3449610174"};

test("The dashboard offers the maintainer's eight templates and Blank Email, and no other", () => {
  const d=load(), all=[...d.ALL_EMAIL_TEMPLATES], mine=all.filter(t=>t.view);
  assert.deepEqual(mine.map(t=>[t.id.slice(7),t.view,t.rule,t.label]),[
    [MINE.failed,"failinsp","","Failed Inspection Follow-Up Reminder"],
    [MINE.ready,"plan","card_ready","Issue Permit Reminder"],
    [MINE.balance,"issue","card_applicant","Permit Balance Due"],
    [MINE.none,"needinsp","card_review","Inspection Reminder"],
    [MINE.expiring,"expiring","","Expiration Reminder"],
    [MINE.historic,"hist","card_inline","Historic or Landmark Application Instructions"],
    [MINE.next,"nextinsp","","Inspection Follow-Up Reminder"],
    [MINE.sign,"sign","sub_balance","Sign Permit Balance Due"]]);
  const rest=all.filter(t=>!t.view);
  assert.deepEqual([...new Set(rest.map(t=>t.label))],["Blank Email"]);
  assert.deepEqual(rest.map(t=>d.templateScope(t)).sort(),[...new Set([...d.REVIEW_TYPES].map(v=>d.templateScopeFor(v.id)))].sort(),"one for every scope");
  for(const t of rest)assert.equal(t.body(d.makePermit("BLD-2099-00001")),"");
});

test("Issued permits: each inspection template only in its queue, chosen by staff, with every value filled in", () => {
  const d=load(), p=d.makePermit("BLDRES-2099-00301"), now=new Date(), ago=n=>new Date(now.getTime()-n*86400000);
  const permit=(issued,done,result)=>Object.assign(p,{has_isd:true,address:"100 Example St",description:"Test work",
    isd_item:{date:ago(issued),type:"Test permit",status:"Issued",insp:done?{known:true,done,lastDate:ago(60),lastType:"Framing",lastResult:result}:{known:true,done:0}}});
  const got=()=>[...d.REVIEW_TYPES].flatMap(v=>d.emailChoices(v.id,p).filter(t=>t.view).map(t=>{
    assert.equal(d.defaultTemplate(v.id,p).label,"Blank Email");return t.id.slice(7);}));
  const text=id=>[...d.ALL_EMAIL_TEMPLATES].find(t=>t.id==="studio_"+id).editor(p);
  permit(200,1,"Passed");assert.deepEqual(got(),[MINE.next]);
  const said=text(MINE.next);
  assert.match(said,/Address: 100 Example St\nPermit Number: BLDRES-2099-00301\nScope Of Work: Test work\nIssued Date: \d\d\/\d\d\/\d{4}\n/);
  assert.match(said,/Type: Framing\nDate: \d\d\/\d\d\/\d{4}\nResult: Passed\nNotes: \[ENTER LAST INSPECTION NOTES\]/);
  // Only the inspector's notes are left, which staff copy from Full Details.
  assert.ok(d.emailRender(said).invalid);
  assert.ok(!d.emailRender(said.replace("[ENTER LAST INSPECTION NOTES]","None")).invalid);
  permit(200,1,"Failed");assert.ok(got().includes(MINE.failed));assert.ok(!got().includes(MINE.none));
  permit(200,0);assert.deepEqual(got(),[MINE.none]);assert.ok(!d.emailRender(text(MINE.none)).invalid);
  assert.match(text(MINE.none),/shows no inspections have been completed/);
  permit(700,1,"Passed");assert.ok(got().includes(MINE.expiring));
  // Expiring without a completed inspection: the draft cannot open before staff fill in or remove those lines.
  permit(700,0);assert.ok(got().includes(MINE.expiring));
  assert.match(text(MINE.expiring),/Type: \[ENTER INSPECTION TYPE\]\nDate: \[ENTER LAST INSPECTION DATE\]/);
});

test("Issue Permit Reminder is chosen for staff only with current evidence that the permit can be issued", () => {
  const issuance=(verdict)=>{
    const d=load({},"issuanceVerdict=function(){return "+JSON.stringify(verdict)+"?{sub:"+verdict+"}:null;};");
    const p=d.makePermit("BLD-2099-00103");
    d.mergeRow(p,{RECORD_ID:p.record_id,ADDR_LINE:"10 Example",DESCRIPTION:"Test work",PlanReview_STATUS:"Approved",ACTIVE_WORKFLOW:"Permit Issuance"});
    return {ready:p.ready,offered:rt=>d.emailChoices(rt,p).some(t=>t.id==="studio_"+MINE.ready),chosen:d.defaultTemplate("plan",p).id,
      issued:()=>{p.has_isd=true;return d.defaultTemplate("plan",p).id;},
      text:()=>[...d.ALL_EMAIL_TEMPLATES].find(t=>t.id==="studio_"+MINE.ready).editor(p),render:d.emailRender};
  };
  for(const [verdict,chosen] of [["SUB_ISS_READY",true],["SUB_ISS_BALANCE",true],["SUB_ISS_BUILDING",false],["'Readiness Not Verified'",false]]){
    const r=issuance(verdict);
    assert.ok(r.ready);assert.ok(r.offered("plan"),verdict+": its filter lists the record");
    assert.ok(!r.offered("zon"));assert.equal(r.chosen,chosen?"studio_"+MINE.ready:"main_blank",verdict);
    assert.ok(!r.render(r.text()).invalid);
    assert.equal(r.issued(),"main_blank",verdict+": already issued in another report");
  }
});

test("Issue Permit Reminder is not offered when the record status says otherwise", () => {
  const row=(status,rows)=>{
    const d=load(), records=new Map();
    d.mergeRow(records.set("BLD-2099-00105",d.makePermit("BLD-2099-00105")).get("BLD-2099-00105"),{RECORD_ID:"BLD-2099-00105",ADDR_LINE:"10 Example",DESCRIPTION:"Test work",PlanReview_STATUS:"Approved",ACTIVE_WORKFLOW:"Permit Issuance"});
    const p=records.get("BLD-2099-00105");
    p.has_iss=true;p.iss_tasks=[].concat(status).map(s=>({evidence:{recordStatus:s}}));
    return {offered:d.emailChoices("plan",p).some(t=>t.id==="studio_"+MINE.ready),blank:d.defaultTemplate("plan",p).id};
  };
  for(const s of ["Rejected","Additional Info Requested","rejected"]) assert.deepEqual(row(s),{offered:false,blank:"main_blank"},s);
  assert.equal(row(["In Process","Rejected"]).offered,false,"any of its issuance rows");
  assert.equal(row("In Process").offered,true);
});

test("The online payment sentence belongs to the filter for a new online submission", () => {
  const d=load(), p=d.makePermit("BLD-2099-00104");
  p.has_itk=true;p.itk_item={balance:18};
  const say=rule=>d.projectEmailTemplates([{id:"x",view:"intake",name:"X",subject:"{record}",body:"Hello\n\n{paymentSection}",rule}])[0].editor(p);
  assert.match(say("intake"),/online account/);
  assert.match(say("manual"),/Balance due: \$18/);assert.doesNotMatch(say("manual"),/online account/);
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
  assert.ok(d.emailNeedsFilling({subject:"[ENTER ISSUE DATE]",body:"OK"}));
  assert.ok(!d.emailNeedsFilling({subject:"Test",body:"OK"}));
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

test("The last inspection's notes are never put in by themselves: staff copy what may be shared", () => {
  const d = withStudio("issued","manual","{lastInspection} {inspectionType} {inspectionResult}\n{inspectionNotes}");
  const p = d.makePermit("BLD-2099-00302");
  const summary = d.issuedInspectionSummary({InspectionsDone:"2", InspectionsPending:"1",
    LastInspectionDate:"2099-02-01", LastInspectionId:"22", LastInspectionType:"Final", LastInspectionResult:"Failed"});
  Object.assign(p,{has_isd:true,isd_item:{date:new Date(2099,0,1),insp:summary}});
  const t = d.emailChoices("issued",p).find(t=>t.id==="studio_fixture");
  assert.equal(t.editor(p),"02/01/2099 Final Failed\n[ENTER LAST INSPECTION NOTES]");
  assert.ok(d.emailNeedsFilling({subject:"Test",body:t.editor(p)}));
});

test("An issued permit cannot get the not-yet-issued reminder, even by manual selection", () => {
  const d=load({}, "issuanceVerdict=function(){return {sub:SUB_ISS_READY};};");
  const p=d.makePermit("BLDNRC-2099-00101");
  d.mergeRow(p,{RECORD_ID:p.record_id,PlanReview_STATUS:"Approved",ACTIVE_WORKFLOW:"Permit Issuance"});
  const offered=()=>d.emailChoices("plan",p).some(t=>t.id==="studio_"+MINE.ready);
  assert.ok(offered());
  p.has_isd=true;
  assert.equal(offered(),false);
  p.has_isd=false;
  p.has_cof=true;
  p.cof_item=d.certificateItemFromRow({IssuedDate:"2099-01-08"});
  assert.equal(offered(),false);
  assert.equal(d.defaultTemplate("plan",p).id,"main_blank");
  p.cof_item=d.certificateItemFromRow({IssuedDate:""});
  assert.ok(offered());
});

test("Certificate templates use the permit issue date, never the task date or a different queue's date", () => {
  const d=withStudio("co","manual","Issued {issued}");
  const p=d.makePermit("BLDNRC-2099-00101");
  p.has_cof=true;
  p.cof_item=d.certificateItemFromRow({IssuedDate:"2099-01-08",CoTaskActive:"Y",CoTaskStart:"2099-02-11"});
  const body=()=>d.ALL_EMAIL_TEMPLATES.find(t=>t.id==="studio_fixture").editor(p);
  assert.equal(body(),"Issued 01/08/2099");
  p.isd_item={date:new Date(2099,2,12)};
  assert.equal(body(),"Issued 01/08/2099");
  p.cof_item.issued=null;
  assert.equal(body(),"Issued [ENTER ISSUE DATE]");
});

test("B2: evidence for the eight suggestions follows template purpose even after Studio replaces the id",()=>{
  const d=load(), now=new Date(), ago=n=>new Date(+now-n*86400000);
  const live={at:ago(0),ok:true,source:'server',freshness:'live'};
  const reports=d.STATE.reports={issued:live,issuedInspections:live,issuance:live};
  const p=d.makePermit('BLDRES-2099-00015');
  const suggest=view=>d.suggestTemplate({...d.ALL_EMAIL_TEMPLATES.find(t=>t.view===view),id:'replacement'},p);
  assert.ok(suggest('hist'));
  assert.equal(suggest('plan'),false);
  const permits=new Map([[p.record_id,p]]);
  for(const balance of ['',0,35]){
    d.mergeIssuanceRows(permits,[{RecordID:p.record_id,Task:'Permit Issuance',Balance:String(balance),FeeNew:'0',FeeItems:'1',Holds:'0',OtherOpenCount:'0',BuildingCount:'0', ProfCount:'1',Active:'Y',Complete:'N'}]);
    for(const view of ['sign','issue']){
      assert.equal(suggest(view),balance===35,view);
      reports.issuance={...live,ok:false};assert.equal(suggest(view),false);reports.issuance=live;
    }
    if(balance===35)assert.ok(suggest('plan'));
  }
  for(const view of ['needinsp','nextinsp','failinsp','expiring']){
    const insp={known:true,lastDate:ago(3),firstDate:ago(2),pending:1,undated:0};
    p.isd_item={insp};
    assert.ok(suggest(view),view);
    for(const key of ['issued','issuedInspections']){
      reports[key]={...live,ok:false};assert.equal(suggest(view),false);reports[key]=live;
    }
    insp.firstDate=ago(-1);assert.equal(suggest(view),false);
    insp.firstDate=ago(2);insp.pending=2;insp.undated=null;assert.equal(suggest(view),false);
    insp.pending=0;insp.known=false;assert.equal(suggest(view),false);
    insp.known=true;insp.lastDate=null;assert.equal(suggest(view),['needinsp','expiring'].includes(view));
  }
});
