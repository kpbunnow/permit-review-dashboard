// Browser scenarios: the Historic view and its report.
// Run just these with: node tools/browser_smoke.cjs historic
"use strict";
const {catchDrafts, captureMail, assert, fs, path, root, version, fixture, xml, historicXml, landUseXml, lifecycleProfile, startSqlFoundationDemo, taskRow, tasksXml, openDisplay, openSupport, openFilters, count, openDetails, noSidewaysScroll} = require("./common.cjs");

module.exports = async function (scenario, origin) {
    await scenario("Template Studio: edit, preview, test, export and reopen an offline library", async p => {
      await p.route("**/studio", r=>r.fulfill({path:path.join(root,"tools","Email_Template_Studio.html"),contentType:"text/html"}));
      await p.goto(origin+"/studio");
      // The messages staff have now come first, with their wording and links.
      const FIRST="Failed Inspection Follow-Up Reminder", LINKED="Permit Balance Due", mine=require("../make_email_places.cjs").shipped().templates.map(t=>t.id);
      assert.equal(await p.inputValue("#title"),FIRST);
      assert.match(await p.inputValue("#body"),/contained items that required correction/);
      assert.equal(await p.locator("#list .entry",{hasText:"In the dashboard"}).count(),8);
      await p.fill("#title","Another Name");
      assert.equal(await p.locator("#list .entry",{hasText:"you changed it"}).count(),1);
      await p.click("#shipped");
      assert.equal(await p.locator("#choices input:enabled").count(),1);
      await p.locator("#choices input:enabled").check();await p.click("#confirm");
      assert.equal(await p.inputValue("#title"),FIRST);
      const linked=p.locator("#list .entry",{hasText:/^\s*Permit Balance Due\s*Online Permits/});
      await linked.click();
      assert.equal(await p.inputValue("#section"),"bcr");assert.equal(await p.inputValue("#view"),"issue");
      assert.equal(await p.inputValue("#rule"),"issue|card_applicant");
      assert.equal(await p.locator("#message a").count(),1);
      // Another address for its link is a change too, and can be taken back.
      await p.click("#links");await p.getByRole("button",{name:"Edit Online Account Login"}).click();
      await p.fill("#linkURL","https://example.org/portal");await p.click("#confirm");
      assert.match(await linked.innerText(),/you changed it/);
      await p.click("#shipped");await p.locator("#choices input:enabled").check();await p.click("#confirm");
      assert.match(await linked.innerText(),/In the dashboard now/);
      // Main view, sub view, filter.
      await p.selectOption("#section","lu");assert.equal(await p.inputValue("#rule"),"lu|manual");
      await p.selectOption("#rule",{label:"One Agency Remaining"});
      assert.match(await p.textContent("#where"),/Site Plan Review › Site Plan · One Agency Remaining/);
      await p.selectOption("#section","bcr");assert.equal(await p.inputValue("#view"),"all_bcr");
      await p.selectOption("#view","issue");await p.selectOption("#rule","issue|card_applicant");
      assert.match(await p.textContent("#where"),/Online Permits · At Permit Issuance · Balance Due/);
      await p.reload();assert.equal(await p.inputValue("#rule"),"issue|card_applicant");
      await p.click("#delete");await p.click("#confirm");await p.reload();
      assert.equal(await p.locator("#list .entry",{hasText:"In the dashboard"}).count(),7,"a deleted one stays away");
      await p.click("#shipped");assert.equal(await p.locator("#choices input:checked").count(),1);await p.click("#confirm");
      assert.equal(await p.inputValue("#title"),LINKED);
      // A browser copy from before 7.71 gets them once.
      await p.evaluate(mine=>{const k="permit-review-email-library-v1",d=JSON.parse(localStorage.getItem(k));
        delete d.dashboard;d.templates=d.templates.filter(t=>!mine.includes(t.id));d.active=d.templates[0].id;localStorage.setItem(k,JSON.stringify(d));},mine);
      await p.reload();assert.equal(await p.locator("#list .entry",{hasText:"In the dashboard"}).count(),8);
      // With 100 links of its own there is no room for one more: the copy stays readable.
      const kept=await p.evaluate(mine=>{const k="permit-review-email-library-v1",old=localStorage.getItem(k),d=JSON.parse(old);
        delete d.dashboard;d.templates=d.templates.filter(t=>!mine.includes(t.id));d.active=d.templates[0].id;d.links={};
        for(let i=0;i<100;i++)d.links["link_n"+i]=["N"+i,"https://example.org/"+i];localStorage.setItem(k,JSON.stringify(d));return old;},mine);
      await p.reload();await p.reload();
      assert.equal(await p.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem("permit-review-email-library-v1")).links).length),100);
      await p.evaluate(old=>localStorage.setItem("permit-review-email-library-v1",old),kept);await p.reload();
      await p.locator("#list .entry",{hasText:"Historic review instructions"}).click();
      const download = async click => {
        const [file] = await Promise.all([p.waitForEvent("download"),p.click(click)]);
        return fs.readFileSync(await file.path());
      };
      assert.equal(await p.locator("#message a").count(),3);
      await p.click("#plain");
      assert.match(await p.textContent("#message"),/https:\/\//);
      await p.click("#rich");
      await p.click("#copy");
      await p.fill("#title","Example notice");
      await p.fill("#body","Work at {address}\n{unknown}");
      assert.ok(await p.isDisabled("#test"));
      await p.fill("#body","Work at {address}");
      await p.press("#body","End");
      await p.click("#links");
      await p.click('#choices [data-code="coa"]');
      assert.equal(await p.locator("#message a").count(),1);
      await p.selectOption("#scenario","missing");
      assert.match(await p.textContent("#message"),/\[ADDRESS\]/);
      await p.selectOption("#scenario","default");
      const file = (await download("#test")).toString();
      assert.ok(file.startsWith("X-Unsent: 1\r\n"));
      assert.doesNotMatch(file,/^(To|Bcc|Cc|From):/im);
      const library = await download("#save");
      await p.click("#export");
      const result = JSON.parse(await download("#confirm"));
      assert.equal(result.format,"permit-templates-v1");
      assert.equal(result.templates.length,1);
      assert.equal(result.templates[0].name,"Example notice");
      assert.equal(result.templates[0].view,"hist");
      assert.match(result.templates[0].body,/\{coa\}/);
      await p.click("#new");
      await p.fill("#title","Another example");
      await p.reload();
      assert.equal(await p.inputValue("#title"),"Another example");
      await p.setInputFiles("#file",{name:"demo.json",mimeType:"application/json",buffer:library});
      await p.click("#confirm");
      assert.equal(await p.inputValue("#title"),"Example notice");
      await p.setViewportSize({width:390,height:820});
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    });

    await scenario("Template Studio: name and reuse a link, export the used subset and insert fields across views", async p => {
      await p.route("**/studio", r=>r.fulfill({path:path.join(root,"tools","Email_Template_Studio.html"),contentType:"text/html"}));
      await p.goto(origin+"/studio");
      const download=async btn=>{
        const [file]=await Promise.all([p.waitForEvent("download"),p.click(btn)]);
        return fs.readFileSync(await file.path());
      };
      const add=async (name,url)=>{
        await p.click("#links");await p.click("#addLink");
        await p.fill("#linkName",name);await p.fill("#linkURL",url);
        await p.click("#confirm");
      };
      await p.locator("#list .entry",{hasText:"Historic review instructions"}).click();
      await add("Other page","https://example.org/other");
      await p.click("#new");
      await p.fill("#title","New message");await p.selectOption("#section","bcr");await p.selectOption("#view","zon");
      await p.fill("#body","Please read");
      await add("My guide","javascript:alert(1)");
      assert.match(await p.textContent("#linkError"),/https/);
      await p.fill("#linkURL","https://example.org/guide?a=1&b=2");await p.click("#confirm");
      assert.equal(await p.textContent("#message a"),"My guide");
      await p.click("#links");await p.getByRole("button",{name:"Edit My guide"}).click();
      await p.fill("#linkName","Plans & fees");await p.click("#confirm");
      await p.reload();
      assert.equal(await p.textContent("#message a"),"Plans & fees");
      await p.click("#plain");
      assert.match(await p.textContent("#message"),/Plans & fees\nhttps:\/\/example.org\/guide\?a=1&b=2/);
      await p.click("#rich");
      await p.click("#subject");await p.press("#subject","End");await p.click("#fields");
      assert.equal(await p.locator("#choices [data-code]").count(),21);
      assert.ok(await p.isDisabled('[data-code="inspectionNotes"]'));
      await p.click('[data-code="work"]');
      assert.match(await p.inputValue("#subject"),/\{work\}/);
      await p.click("#body");await p.press("#body","Control+End");await p.click("#fields");
      await p.fill('[aria-label="Find a field"]',"preservation");
      await p.click('[data-code="team"]');
      assert.match(await p.inputValue("#body"),/\{team\}/);
      await p.click("#body"); await p.press("#body","Control+End"); await p.click("#fields");
      await p.fill('[aria-label="Find a field"]',"last inspection");
      assert.equal(await p.locator("#choices [data-code]:visible").count(),4);
      await p.fill('[aria-label="Find a field"]',"status");
      assert.ok(await p.isVisible('[data-code="inspectionResult"]'));
      await p.fill('[aria-label="Find a field"]',"notes");
      await p.click('[data-code="inspectionNotes"]');
      assert.match(await p.textContent("#message"),/Framing meets the approved plans/);
      await p.selectOption("#scenario","missing");
      assert.match(await p.textContent("#message"),/\[ENTER LAST INSPECTION NOTES\]/);
      await p.selectOption("#scenario","default");
      const backup=await download("#save");
      assert.equal(Object.keys(JSON.parse(backup).links).length,4);   // two of its own, two of the dashboard's messages
      await p.click("#export");const result=JSON.parse(await download("#confirm"));
      assert.match(result.templates[0].body,/\{inspectionNotes\}/);
      assert.deepEqual(result.links,{link_my_guide:["Plans & fees","https://example.org/guide?a=1&b=2"]});
      const bad={...result,links:{link_my_guide:["Fake","javascript:alert(1)"]}};
      await p.setInputFiles("#file",{name:"bad.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(bad))});
      await p.click("#close");
      assert.equal(await p.textContent("#message a"),"Plans & fees");
      await p.setInputFiles("#file",{name:"saved.json",mimeType:"application/json",buffer:backup});
      await p.click("#confirm");await p.click("#links");await p.click('[data-code="link_other_page"]');
      assert.equal(await p.locator("#message a").count(),2);
    });

    await scenario("Template Studio: a filter's message is offered on exactly the records the list shows with it", async p => {
      const {places}=require("../make_email_places.cjs"), D=require("../manual/manual_data.cjs"), main=D.mainReport(), iss=D.issued();
      const all=places().flatMap(s=>s[2].flatMap(t=>t[2].flatMap(g=>g[2].map(r=>[g[0],r[0]])))).filter(x=>/^(card|sub|queue)_/.test(x[1]));
      const items=all.map((x,i)=>({id:"f"+i,view:x[0],rule:x[1],name:"F"+i,subject:"{record}",body:"Hello"}));
      const html=fs.readFileSync(path.join(root,"Permit_Review_Dashboard.html"),"utf8")
        .replace("ALL_EMAIL_TEMPLATES = projectEmailTemplates([","ALL_EMAIL_TEMPLATES = projectEmailTemplates(["+JSON.stringify(items).slice(1,-1)+",")
        .replace(/\}\)\(\);\s*<\/script>/,m=>"window.offeredIds=function(rt,id){return STATE.permits.filter(function(p){return emailChoices(rt,p).some(function(t){return t.id===id;});}).map(function(p){return p.record_id;}).sort();};"+m);
      // Twice: Site Plan's hand-written cases fill its LM queues, and need their own day.
      let found=0, views=new Set(), seen=new Set();
      for(const again of [false,true]){
      await p.unrouteAll();
      await p.route(origin+"/",r=>r.fulfill({contentType:"text/html",body:html}));
      await p.clock.setFixedTime(again?new Date(2099,2,18,9,0,0):D.TODAY);
      const answers={"ssrs":[main.xml],"historic":[D.fixture("historic_report.xml")],"landuse":[D.fixture(again?"site_plan_cases_answer.xml":"land_use_report.xml")],"site_approvals":[D.fixture("site_approvals.xml"),1],"db/tasks":[main.tasksXml,2],
        "db/issuance":[D.issuance(),3],"db/issued":[iss.issued,3],"db/issued_inspections":[iss.inspections,1],"db/intake":[D.intake(),2],"db/certificates":[D.fixture("co_cases_answer.xml"),3]};
      for(const [name,[body,schema]] of Object.entries(answers)) await p.route("**/"+name+".xml",r=>r.fulfill({contentType:"application/xml",
        headers:Object.assign({"X-Dashboard-Freshness":"live"},schema?{"X-Dashboard-Schema":String(schema)}:{}),body}));
      await p.goto(origin+"/");
      for(let i=0;i<all.length;i++){
        if(again&&all[i][0]!=="lu")continue;
        const [view,rule]=all[i], card={inline:0,review:1,professional:2,applicant:3,done:4,ready:5,other:6}[rule.slice(5)];
        const shown=await p.evaluate(async ([view,rule,card])=>{
          const quiet=async()=>{do{await new Promise(r=>setTimeout(r,30));}while(document.getElementById("refreshBtn").disabled||
            document.querySelector("#reportBadges [data-state=loading],#reportBadges [data-state=refreshing]"));};   // opening a view does not disable Refresh
          const pick=(el)=>{if(!el.checked)el.click();};
          document.getElementById("clear").click();
          const section=document.querySelector('input[name=section][value="'+(view==="lu"?"lu":"bcr")+'"]');pick(section);
          pick(document.querySelector('input[name=rt][value="'+view+'"]'));await quiet();
          document.querySelectorAll(".f-cat:checked,.f-needsub:checked").forEach(c=>c.click());
          const queue=document.getElementById("queuePreset"),child=!queue.querySelector("option[value=online-unassigned]").disabled;
          if(rule.startsWith("queue_")){const v=rule.slice(6);queue.value=v==="unassigned"&&child?"online-unassigned":v;queue.dispatchEvent(new Event("change"));}
          else{document.querySelectorAll(".f-cat")[!rule.startsWith("sub_")?card:/^sub_(under|received)$/.test(rule)?1:5].click();
            if(rule.startsWith("sub_"))document.querySelectorAll(".f-needsub")[["sub_under","sub_received","sub_ready","sub_balance","sub_verify","sub_building","sub_professional"].indexOf(rule)].click();}
          if(document.querySelector("input[name=rt]:checked").value!==view)throw Error("left "+view+" for "+rule);
          return [...document.querySelectorAll("#list .rec:not(.hidden)")].map(r=>r.dataset.recordId).sort();
        },[view,rule,card]);
        // The list shows a balance the issuance answer does not confirm; a message asks for it only with that (D-107).
        const due=rule==="sub_balance"?shown.filter(id=>D.issuance().includes('"'+id+'"')):shown;
        assert.deepEqual(await p.evaluate(([v,id])=>offeredIds(v,id),[view,"studio_f"+i]),due,view+" "+rule);
        found+=shown.length;if(shown.length){views.add(view);seen.add(view+" "+rule);}
      }
      }
      for(const q of ["ready","lmone","lmcheck","unassigned"])assert.ok(seen.has("lu queue_"+q),q+" listed something");
      assert.ok(seen.size>=60&&found>80,seen.size+" filters listed "+found+" records");
      for(const v of ["plan","zon","sign","hist","lu","intake","issue","co"])assert.ok(views.has(v),v+" listed something");
    });

    // 7.75 (maintainer): Create Email goes straight to the Outlook draft. No window.
    await scenario("Create Email: one click asks for one unsent draft with everybody ticked, says what to check, and falls back when Outlook cannot open it", async p => {
      await captureMail(p,"deny");
      const state={}, posts=await catchDrafts(p,state), alerts=[];
      p.on("dialog",d=>{alerts.push(d.message());d.accept();});
      let mails='windows@example.com;other@example.org;third@example.org;WINDOWS@example.com';
      await p.route("**/historic.xml", r => r.fulfill({contentType:"application/xml",body:historicXml.replace('windows@example.com',mails).replace('Replace 3 windows','Replace 3 windows&#13;&#10;Second {line}')}));
      await p.goto(origin + "/?window=app"); await count(p,4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p,7);
      const rec=p.locator('.rec',{hasText:'BLDRPR-2026-90001'}), button=rec.locator('.emailsel'), note=rec.locator('.email-note');
      await rec.locator('.cbtn').click();
      await button.click();
      assert.match(alerts.pop(),/Select at least one valid contact/);
      await rec.locator('.pick').first().check();
      // Two clicks while the first draft is on its way: one draft.
      let go;state.hold=new Promise(r=>{go=r;});
      await button.click();await button.click();
      assert.equal(await note.innerText(),'Opening the draft\u2026');
      go();state.hold=null;
      await p.waitForFunction(()=>/^Check Outlook/.test(document.querySelector('.email-note').textContent));
      assert.equal(await note.innerText(),'Check Outlook for the draft.');
      assert.equal(await p.locator('dialog[open]').count(),0);
      assert.equal(await rec.locator('.cpanel').isVisible(),true);
      assert.equal(posts.length,1);
      const [method,data]=posts[0];
      assert.equal(method,'draft-open');
      assert.deepEqual([data.to,data.cc,data.bcc],[['windows@example.com','other@example.org','third@example.org'],[],[]]);
      assert.match(data.subject,/^BLDRPR-2026-90001 - 10 1 EXAMPLE ST - Historic or Landmark Application Instructions/);
      assert.equal(data.body.match(/^\{\w+\}$/gm).length,4);
      assert.match(data.body,/Replace 3 windows\n?.*Second \(line\)/);assert.doesNotMatch(data.body,/\r/);
      assert.deepEqual(await p.evaluate(()=>[window.__clip,window.__mail]),[[],[]]);
      // In a narrow window the line wraps inside the panel.
      await p.setViewportSize({width:390,height:820});
      await noSidewaysScroll(p);await p.setViewportSize({width:1280,height:800});
      // A double-click is one draft, also when the first is made at once.
      await button.dblclick();await p.waitForFunction(()=>/^Check Outlook/.test(document.querySelector('.email-note').textContent));
      await p.waitForTimeout(200);assert.equal(posts.length,2);posts.pop();
      // Refused as it is: say so, not "try again".
      state.status=400;await button.click();
      await p.waitForFunction(()=>/^This message could not be made/.test(document.querySelector('.email-note').textContent));
      // An answer that may or may not have opened a draft: no second one unasked.
      state.status=500;await button.click();
      await p.waitForFunction(()=>/^Could not confirm/.test(document.querySelector('.email-note').textContent));
      assert.equal(await p.evaluate(()=>window.__mail.length),0);
      // This computer says it cannot open the file: the mail program's own link.
      state.status=503;await button.click();
      await p.waitForFunction(()=>window.__mail.length===1);
      assert.match(decodeURIComponent((await p.evaluate(()=>window.__mail))[0]),/^mailto:windows@example\.com[,;]other@example\.org/);
      // An address the page no longer has for this permit is never written to.
      state.status=0;
      await rec.locator('.pick').first().evaluate(e=>e.setAttribute('data-email','gone@example.org'));
      await button.click();
      assert.match(alerts.pop(),/contacts of this record changed/);
      assert.equal(posts.length,1);
      // In a browser: the same message as a file.
      await p.goto(origin); await count(p,4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p,7);
      await rec.locator('.cbtn').click();await rec.locator('.pick').first().check();
      const download=p.waitForEvent("download");
      await button.click();
      assert.equal((await download).suggestedFilename(),"Permit-draft.eml");
      assert.match(await note.innerText(),/Open Permit-draft\.eml from Downloads/);
      assert.deepEqual(posts[1],['draft-download',data]);
    });

    await scenario("Historic reviewer and category must match the same review task", async p => {
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      await openFilters(p); await p.locator('.f-rev[value="Lena Landmark"]').locator('..').click(); await count(p, 2);
      await p.locator('.f-cat[value="Revisions Needed"]').locator('..').click(); await count(p, 0);
    });

    await scenario("7.09: a filter that picks a permit's other Historic task moves its age, date, Copy List row and Full Details to it", async p => {
      await p.addInitScript(() => { window.__clip = []; Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {
        write: async items => { window.__clip.push(await (await items[0].getType('text/plain')).text()); },
        writeText: async t => { window.__clip.push(t); }}}); });
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.goto(origin); await count(p, 4);
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      const rec = p.locator('.rec[data-record-id="BLDRPR-2026-90008"]');
      const copied = async () => {
        const n = await p.evaluate(() => window.__clip.length);
        await p.locator('#copyListBtn').click();
        await p.waitForFunction(n => window.__clip.length > n, n);
        const line = (await p.evaluate(() => window.__clip[window.__clip.length - 1])).split('\r\n')
          .find(l => l.startsWith('BLDRPR-2026-90008\t'));
        await p.waitForFunction(() => document.getElementById('copyListBtn').textContent === 'Copy List', null, {timeout: 6000});
        return line.split('\t');
      };
      // No filter: the task that decides the status (Hannah's resubmit).
      const before = await copied();
      assert.equal(before[3], 'Hannah Historian');
      assert.equal(before[5], await rec.locator('.rec-date').innerText());
      // Lena's approved Landmark task, picked by the reviewer filter.
      await openFilters(p); await p.locator('.f-rev[value="Lena Landmark"]').locator('..').click(); await count(p, 2);
      const after = await copied();
      assert.equal(after[3], 'Lena Landmark');
      assert.equal(after[5], '03/04/2026');
      assert.equal(await rec.locator('.rec-date').innerText(), '03/04/2026', 'the row date follows the picked task');
      assert.equal(after[6], (await rec.locator('.age-t').innerText()).replace('\u2014', ''), 'Days matches the age badge');
      assert.notEqual(after[6], before[6]);
      await (await openDetails(rec)).click();
      // FD1: the window leads with the row's task (before: a marked table row).
      const picked = p.locator('#drawer .dr-decision');
      await picked.waitFor();
      assert.match(await picked.innerText(), /Lena Landmark/);
      assert.match(await picked.innerText(), /Shown in the list/);
      assert.match(await picked.innerText(), /03\/04\/2026/);
      assert.equal(/(\d+) business days/.exec(await picked.locator('.dd-age').innerText())[1], after[6]);
    });

    await scenario("Historic view: lists, filters and ages like the other three", async p => {
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      await p.goto(origin); await count(p, 4);
      // Labels: "Review" is dropped, a fourth option is added.
      // (Land Use's button exists but belongs to the other section, so it is hidden.)
      const labels = await p.locator('.seg-opt:not(.hidden) span').allInnerTexts();
      assert.deepEqual(labels, ["Building Code", "Zoning", "Sign/Letter", "Historic", "Online Permits", "Intake", "Needs Information", "Intake Task Still Open", "Issued Permits", "Needs Inspection", "Needs Next Inspection", "Failed Inspection Needs Follow-Up", "About To Expire", "Need Renewal Or Final Inspection", "Expired Close Permit", "Certificate Of Occupancy"]);
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      // Seven unfinished Historic permits; Not Required and approval-only are excluded.
      await count(p, 7);
      // "N of M" counts the permits in THIS review type, not every permit loaded.
      assert.equal(await p.locator('#countbar').innerText(), "7 of 7 permits shown");
      const text = await p.locator('.rec:not(.hidden)').allInnerTexts();
      assert.ok(!text.some(t => /BLDRPR-2026-90003/.test(t)), "approval-only permit is not Historic work");
      assert.ok(text.some(t => /BLDRPR-2026-90001/.test(t) && /Third Lake Ridge/.test(t)));
      // A permit that is in both reports shows its Historic review here.
      assert.ok(text.some(t => /TEST-2026-0002/.test(t) && /Hannah Historian/.test(t) && /Revisions Needed/.test(t)));
      // District / landmark bubbles in each header, and a filter for the seven groups.
      const bubbles = await p.locator('.rec:not(.hidden) .badge.hist-grp').allInnerTexts();
      assert.ok(bubbles.includes("Third Lake Ridge") && bubbles.includes("Landmark") && bubbles.includes("Adjacent to Landmark"));
      assert.doesNotMatch(text.join(" "), /Task:/);      // the Task line is gone
      await openFilters(p); const groupPills = await p.locator('#histGroupList .revpill span').allInnerTexts();
      assert.deepEqual(groupPills, ["Marquette Bungalows", "Third Lake Ridge", "First Settlement", "Mansion Hill", "University Heights", "Landmark", "Adjacent to Landmark"]);
      await openFilters(p); await p.locator('.f-hgrp[value="Landmark"]').locator('..').click(); await count(p, 3);        // TEST-2026-0002, -90007, -90008
      await openFilters(p); await p.locator('.f-hgrp[value="Adjacent to Landmark"]').locator('..').click(); await count(p, 4);   // either group
      await openFilters(p); await p.locator('.f-hgrp[value="Landmark"]').locator('..').click(); await openFilters(p); await p.locator('.f-hgrp[value="Adjacent to Landmark"]').locator('..').click();
      await count(p, 7);
      // The group row and bubbles belong to this view only.
      await p.locator('input[name=rt][value=plan]').locator('..').click(); await count(p, 4);
      assert.equal(await p.locator('#histGroupList').isVisible(), false);
      assert.equal(await p.locator('.rec:not(.hidden) .badge.hist-grp').first().isVisible(), false);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      // The reviewer filter lists the Historic reviewers, and narrows the list.
      await openFilters(p); await p.locator('.f-rev[value="Hannah Historian"]').locator('..').click();
      await count(p, 3);      // her unfinished records; approval-only is excluded
      // Reset goes back to the Building tab (as for every view); return to Historic.
      await p.locator('#clear').click(); await p.locator('input[name=rt][value=plan]').locator('..').click(); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      // Status cards work on this view; Approved is labelled plainly.
      assert.match(await p.locator('.card[data-cat^="Approved"] .card-l').innerText(), /^Has Approved Tasks$/);
      await p.locator('.f-cat[value="Revisions Needed"]').locator('..').click(); await count(p, 2);      // TEST-2026-0002 and -90008 (its Historic task wants a resubmit)
      // The other views never show a Historic-only permit.
      await p.locator('#clear').click(); await p.locator('input[name=rt][value=plan]').locator('..').click(); await count(p, 4);
      assert.doesNotMatch(await p.locator('#list').innerText(), /BLDRPR-2026-90001/);
      // Two tasks: Landmark Review and Local Historic Review, told apart by label.
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      const rec8 = p.locator('.rec', { hasText: 'BLDRPR-2026-90008' });
      // Both tasks are on the record; the row shows the one that decides
      // status, age and queue (Local Historic: Revisions Needed outranks
      // Landmark's Approved). 6.21: no "Most urgent" tag or "Show All";
      // Full Details lists both.
      assert.deepEqual((await rec8.locator('.track.t-hist').evaluateAll(es => es.map(e => e.getAttribute('data-label')))).sort(), ["Landmark Review", "Local Historic Review"]);
      // 6.51 (staff request): one line, no task names, no balance in Historic.
      assert.equal(await rec8.locator('.track.t-hist:visible').count(), 1);
      assert.equal(await rec8.locator('.track.t-hist:visible').getAttribute('data-label'), "Local Historic Review");
      assert.equal(await rec8.locator('.trk-h:visible').count(), 0);
      assert.equal(await p.locator('#list .balance:visible').count(), 0);
      assert.equal(await rec8.locator('.track.t-hist-hld.is-lead').count(), 1);
      assert.equal(await rec8.locator('.lead-tag, .tasks-toggle, .task-summary').count(), 0);
      const rec7 = p.locator('.rec', { hasText: 'BLDRPR-2026-90007' });
      // 5.97: one task on the card, so no name (the view button says Historic); Full Details names it.
      assert.equal(await rec7.locator('.track.t-hist:not(.hidden)').count(), 1);
      assert.equal(await rec7.locator('.track.t-hist:not(.hidden) .trk-h').count(), 0);   // only Landmark has data
      assert.equal(await rec7.locator('.track.t-hist:not(.hidden)').getAttribute('data-label'), "Landmark Review");
      const rec9 = p.locator('.rec', { hasText: 'BLDRPR-2026-90009' });
      assert.equal(await rec9.locator('.track.t-hist:not(.hidden)').count(), 1);   // neither: one block
      assert.equal(await rec9.locator('.track.t-hist:not(.hidden)').getAttribute('data-label'), "Local Historic Review");
      // A reviewer on either task finds the permit.
      await openFilters(p); await p.locator('.f-rev[value="Lena Landmark"]').locator('..').click(); await count(p, 2);   // -90007 and -90008
      await p.locator('#clear').click(); await p.locator('input[name=rt][value=plan]').locator('..').click(); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      // Header line names what was set aside.
      const health = await p.locator('#dataHealth').textContent();
      assert.match(health, /1 inactive-only permit excluded from the review lists \(BLDRPR-2026-90004\)/);
      assert.match(health, /unrecognized status/);
    });

    await scenario("Historic view: its own email template with explicit plain fallback", async p => {
      await captureMail(p, "record");
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      await catchDrafts(p, {status: 503});          // this computer cannot open the formatted draft
      await p.goto(origin + "/?window=app"); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      const rec = p.locator('.rec', { hasText: 'BLDRPR-2026-90001' });
      await rec.locator('.cbtn').click();
      assert.equal(await rec.locator('.tmpl-toggle').getAttribute('aria-expanded'),'true');
      // Only the Historic template and Blank Email are offered here, and the template is the ticked one.
      const shown = await rec.locator('.tmpl-opt:visible').allInnerTexts();
      assert.deepEqual(shown.map(s => s.trim()), ["Historic or Landmark Application Instructions","Blank Email"]);
      assert.equal(await rec.locator('.tmpl-opt:visible input').first().isChecked(), true);
      await rec.locator('.pick').first().check();
      await rec.locator('.emailsel').click();
      await p.waitForFunction(() => window.__mail.length === 1);
      const mail = await p.evaluate(() => window.__mail);
      const clip = await p.evaluate(() => window.__clip);
      assert.equal(mail.length, 1);
      const url = decodeURIComponent(mail[0]);
      assert.match(url, /windows@example\.com/);
      assert.match(url, /BLDRPR-2026-90001 - 10 1 EXAMPLE ST - Historic or Landmark Application Instructions/);
      assert.match(url, /Paste the message here \(Ctrl\+V\)/);
      assert.ok(mail[0].length <= 1900);
      assert.equal(clip.length, 1);
      assert.match(clip[0], /We have received your online application\.\n\nAddress: 10 1 EXAMPLE ST\nPermit Number: BLDRPR-2026-90001\nScope Of Work: Replace 3 windows/);
      assert.match(clip[0], /Illustrated Design Standards \(PDF\)/);
      assert.match(await rec.locator('.email-note').innerText(), /message is copied/);
      // On another view the same permit offers the ordinary templates, not this one.
      await p.locator('#clear').click(); await p.locator('input[name=rt][value=plan]').locator('..').click(); await count(p, 4);
      const rec2 = p.locator('.rec', { hasText: 'TEST-2026-0002' });
      await rec2.locator('.cbtn').click();
      assert.equal(await rec2.locator('.tmpl-toggle').getAttribute('aria-expanded'),'true');
      const other = (await rec2.locator('.tmpl-opt:visible').allInnerTexts()).map(s => s.trim());
      assert.deepEqual(other, ["Blank Email"]);
    });

    await scenario("Historic view: the metrics count each open task under its own reviewer", async p => {
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      await p.locator('#metricsBtn').click();
      const rowFor = async name => (await p.locator('#metricsPanel tr', { hasText: name }).first().innerText())
        .split(/\t/).map(s => s.trim());
      const head = (await p.locator('#metricsPanel thead tr').first().innerText()).split(/\t/).map(s => s.trim());
      const done = head.findIndex(h => /review done/i.test(h));
      assert.ok(done > 0, head.join("|"));
      // BLDRPR-2026-90008: Lena's Landmark task is approved, Hannah's Local
      // Historic task wants a resubmit. Lena's approved task now counts for her.
      assert.equal((await rowFor("Lena Landmark"))[done], "1");
      // ...and the permit-level totals still count that permit once.
      assert.match(await p.locator('#metricsPanel').innerText(), /Lena Landmark/);
    });

    await scenario("Historic view: a long email whose copy fails is not opened as a paste note", async p => {
      // If the clipboard write is refused, the draft must NOT open saying
      // "paste" (that would paste whatever was copied before); the full link
      // is tried instead, with an explanation.
      await captureMail(p, "deny");
      const dialogs = [];
      p.on("dialog", d => { dialogs.push(d.message()); d.accept(); });
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:historicXml}));
      await catchDrafts(p, {status: 503});          // this computer cannot open the formatted draft
      await p.goto(origin + "/?window=app"); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      const rec = p.locator('.rec', { hasText: 'BLDRPR-2026-90001' });
      await rec.locator('.cbtn').click();
      await rec.locator('.pick').first().check();
      await rec.locator('.emailsel').click();
      await p.waitForFunction(() => window.__mail.length === 1);
      const url = decodeURIComponent(await p.evaluate(() => window.__mail[0]));
      assert.doesNotMatch(url, /Paste the message here/);
      assert.match(url, /Certificate of Approval/);
      assert.equal(dialogs.length, 0);
      assert.match(await rec.locator('.email-note').innerText(), /may be cut short/);
    });

    await scenario("Historic view: a failed refresh keeps the last good Historic data", async p => {
      let historicUp = true;
      await p.route("**/historic.xml", route => historicUp
        ? route.fulfill({contentType:"application/xml",body:historicXml})
        : route.fulfill({status:500,contentType:"text/plain",body:"The report server returned HTTP 500."}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      historicUp = false;
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => /could not be refreshed/.test(document.getElementById("sourceBanner").textContent));
      await count(p, 7);                                     // still there
      assert.match(await p.locator('#sourceBanner').innerText(), /Historic report could not be refreshed \(HTTP 500\)\. Showing the copy loaded/);
      historicUp = true;
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => document.getElementById("sourceBanner").classList.contains("hidden"));
      await count(p, 7);
    });

    await scenario("Historic view: when its report fails, the other three keep working and it says why", async p => {
      // (the default route already answers 404)
      await p.goto(origin); await count(p, 4);
      // Working views carry no warning; the Historic badge and button do.
      assert.equal(await p.locator('#sourceBanner').isVisible(), false);
      assert.match(await p.locator('.src-badge[data-report=historic]').getAttribute('title'), /Unavailable\. HTTP 404/);
      assert.equal(await p.locator('input[name=rt][value=hist]').locator('..').evaluate(el => el.classList.contains('src-warn')), true);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 0);
      assert.match(await p.locator('#sourceBanner').innerText(), /Historic report could not be loaded \(HTTP 404\)/);
      assert.match(await p.locator('#emptyStateText').innerText(), /no permits until the Historic report loads/);
      assert.doesNotMatch(await p.locator('#dataHealth').textContent(), /Historic/);   // said once, not twice
      await p.locator('input[name=rt][value=zon]').locator('..').click(); await count(p, 3);
    });

    await scenario("Historic view: a report with moved columns is refused, not misread", async p => {
      const moved = historicXml.replace(/cell0=/g, "cellX=").replace(/cell1=/g, "cell0=").replace(/cellX=/g, "cell1=");
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:moved}));
      await p.goto(origin); await count(p, 4);
      assert.match(await p.locator('.src-badge[data-report=historic]').getAttribute('title'), /different layout/);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 0);
    });

    await scenario("superseded Historic responses cannot replace newer fallback data", async p => {
      let held, calls = 0, ready;
      const intercepted = new Promise(resolve => { ready = resolve; });
      await p.route('**/historic.xml', r => {
        calls++;
        if (calls === 1) { held = r; ready(); return; }
        return calls === 2
          ? r.fulfill({contentType:'application/xml',body:historicXml.replace(/Hannah Historian/g,'New Reviewer')})
          : r.fulfill({status:503,body:'synthetic outage'});
      });
      await p.goto(origin); await intercepted;
      await p.locator('#fileInput').setInputFiles({name:'manual.xml',mimeType:'application/xml',buffer:Buffer.from(fixture)});
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      const oldResponse = p.waitForResponse('**/historic.xml');
      await held.fulfill({contentType:'application/xml',body:historicXml.replace(/Hannah Historian/g,'Old Reviewer')});
      await (await oldResponse).finished(); await p.waitForTimeout(100);
      await p.locator('#refreshBtn').click();
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=hist]').locator('..').click();
      assert.match(await p.locator('#list').innerText(), /New Reviewer/);
      assert.doesNotMatch(await p.locator('#list').innerText(), /Old Reviewer/);
    });

    await scenario("main data renders while Historic is still pending", async p => {
      let held, ready; const waiting = new Promise(resolve => { ready = resolve; });
      await p.route('**/historic.xml', r => { held = r; ready(); });
      await p.goto(origin); await waiting; await count(p, 4);
      assert.equal(await p.locator('#statusOverlay').isVisible(), false);
      assert.equal(await p.locator('#refreshBtn').isDisabled(), true);
      await held.fulfill({contentType:'application/xml',body:historicXml});
      await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
    });

    await scenario("Historic remains usable when the main report fails", async p => {
      await p.route('**/ssrs.xml', r => r.fulfill({status:503,body:'synthetic main outage'}));
      await p.route('**/historic.xml', r => r.fulfill({contentType:'application/xml',body:historicXml}));
      await p.goto(origin); await p.waitForFunction(() => !document.getElementById('refreshBtn').disabled);
      assert.equal(await p.locator('#statusOverlay').isVisible(), false);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 7);
      assert.equal(await p.locator('#sourceBanner').isVisible(), false);
      assert.equal(await p.locator('.src-badge[data-report=historic]').getAttribute('data-state'), 'current');
      // The main report's failure is not hidden behind the working Historic one.
      assert.equal(await p.locator('.src-badge[data-report=main]').getAttribute('data-state'), 'unavailable');
      await p.locator('input[name=rt][value=plan]').locator('..').click();
      assert.match(await p.locator('#sourceBanner').innerText(), /Active Workflow report could not be loaded \(HTTP 503\)/);
    });

    await scenario("Historic from the database: a blank active Landmark task stays beside an approved companion", async p => {
      // Roadmap A2: presence comes from the explicit workflow flags.
      const xml = '<Report xmlns="ActiveLandmarkHistoricReviewPermits" Name="ActiveLandmarkHistoricReviewPermits" DashboardSource="database">' +
        '<Tablix1><Details_Collection><Details RecordID="BLDRES-2026-77001" Address="1 EXAMPLE ST" IntakeDate="2026-11-02T00:00:00" ' +
        'Tasks="Landmark Review, Permit Issuance" HistoricStatus="Approved" HistoricReviewer="Example Companion" ' +
        'LandmarkActive="Y" LandmarkComplete="N" HistoricActive="N" HistoricComplete="Y" /></Details_Collection></Tablix1></Report>';
      await p.route("**/historic.xml", route => route.fulfill({contentType:"application/xml",body:xml}));
      await p.goto(origin); await count(p, 4);
      await p.locator('input[name=rt][value=hist]').locator('..').click(); await count(p, 1);
      const rec = p.locator('.rec[data-record-id="BLDRES-2026-77001"]');
      // One task on the card (5.97: no name; the block is the Landmark one).
      assert.equal(await rec.locator('.track:visible').getAttribute('data-label'), "Landmark Review");
      assert.doesNotMatch(await rec.innerText(), /Example Companion/);
      await (await openDetails(rec)).click();
      assert.match(await p.locator('.dr-record').innerText(), /Local Historic Review: Approved by Example Companion/);
      // Its one task leads the window and is in no table beside it.
      assert.equal(await p.locator('#drawer .dr-decision dt').first().innerText(), 'Landmark Review');
      assert.equal(await p.locator('#drawer tr[data-track]').count(), 0);
    });
};
