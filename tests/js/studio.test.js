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
