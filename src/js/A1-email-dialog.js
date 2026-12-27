// ============================================================================
// CONTACT EMAIL — one transient editor shared by Contact and Full details.
// The draft stays tied to the record snapshot even during background refresh.
// ============================================================================
var _emailDraft = null;
var EMAIL_SIGNATURE_KEY = "permit-dash-email-signature";

function em(id){ return document.getElementById("em" + id); }

// The remark Full details makes about this permit's contacts (contactNote),
// above the recipients; empty when there is none. Kept in step while the window
// is open (syncContactNotes). It is only shown: the message is written from the
// fields, and nobody is removed or excluded because of it. The box is never
// hidden and is filled only once the window is open: a screen reader announces
// a change in a status box that is already there.
function syncEmailContactNote(){
  var p = _emailDraft && STATE.byId && STATE.byId.get(_emailDraft.permit.record_id);
  var text = p ? contactNote(p, new Date()) : "", box = em("Contacts");
  if (box.textContent !== text) box.textContent = text;
}

function sendSelectedEmails(btn){
  var box = btn.closest(".cpanel"), rt = reviewType();
  var p = STATE.byId.get(btn.closest("[data-record-id]").getAttribute("data-record-id"));
  var picks = selectedRecipients(box);
  if (!p || !picks.length) {
    alert("Select at least one valid contact email address first.");
    return;
  }
  var radio = box.querySelector('input[type=radio]:checked');
  var chosen = emailChoices(rt, p).filter(function(t){ return radio && radio.value === t.id && !t.unavailable; })[0];
  if (!chosen) { alert("This template is unavailable. Reopen Contacts and choose another template."); return; }
  _emailDraft = {permit: p, rt: rt, template: chosen, picks: picks, busy: false};
  em("Context").innerHTML = permitNumberHtml(p.record_id, p) + " · " + esc(chosen.label);
  em("People").innerHTML = picks.map(function(address){
    return '<label><select aria-label="Recipient type for ' + esc(address) + '">' +
      '<option value="to">To</option><option value="cc">Cc</option><option value="bcc">Bcc</option>' +
      '<option value="skip">Exclude</option></select><span>' + esc(address) + '</span></label>';
  }).join("");
  em("Subject").value = chosen.subjectFn(p);
  em("Body").value = chosen.editor(p);
  em("Saved").textContent = "";
  em("Signature").value = "";
  try { em("Signature").value = localStorage.getItem(EMAIL_SIGNATURE_KEY) || ""; } catch (e) {}
  var method = em("Method");
  method.options[0].disabled = !inAppWindow();
  method.options[1].disabled = window.location.protocol === "file:";
  method.options[2].textContent = CONFIG.EMAIL_MODE === "owa" ? "Outlook web · plain text (To only)" : "Mail app · plain text (To only)";
  method.value = inAppWindow() ? "open" : method.options[1].disabled ? "plain" : "download";
  if (chosen.usesInspectionNotes) loadEmailInspection(_emailDraft);
  paintEmail();
  document.getElementById("emailDialog").showModal();
  syncEmailContactNote();
  document.querySelector("#emailDialog .em-edit").scrollTop = 0;
}

// Reuse the one-permit Full details request only for a selected template.
// Keep potentially private comments outside the message until staff opt in.
function loadEmailInspection(draft){
  var p = draft.permit, summary = p.isd_item && p.isd_item.insp;
  var status = em("InspectionStatus");
  var missing = "No verified notes available. Enter the notes yourself or remove the field.";
  status.textContent = missing;
  if (!summary || !summary.known || !summary.done || !summary.lastId || !summary.lastDate) return;
  status.textContent = "Checking the last completed inspection…";
  scopedFetch("inspections", {record: p.record_id}).then(function(entry){
    if (_emailDraft !== draft) return;
    var notes = emailInspectionNotes(p, summary, entry);
    status.textContent = notes ? fmtDate(summary.lastDate) + " · Check that these notes can be shared with the recipient." : missing;
    em("InspectionText").textContent = notes;
    em("UseNotes").hidden = !notes;
  }).catch(function(){
    if (_emailDraft === draft) status.textContent = missing;
  });
}

function emailInputs(draft){
  var body = em("Body").value, signature = em("Signature").value.trim();
  var data = {to: [], cc: [], bcc: [], subject: em("Subject").value.trim(),
    body: body + (signature ? (body ? "\n\n" : "") + signature : "")};
  em("People").querySelectorAll("select").forEach(function(select, i){
    if (select.value !== "skip") data[select.value].push(draft.picks[i]);
  });
  return data;
}

function emailIssue(data, rendered, method){
  var all = data.to.concat(data.cc, data.bcc);
  if (!all.length || all.length > 50) return "Select between 1 and 50 recipients.";
  if (all.some(function(a){
    return a.length > 254 || !/^[a-z0-9_+'-]+(?:\.[a-z0-9_+'-]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(a);
  })) return "Check the contact addresses. Exclude any unusable address.";
  if (!data.subject || data.subject.length > 255 || /[\x00-\x1f\x7f]/.test(data.subject)) return "Enter a subject of up to 255 characters.";
  if (rendered.invalid || emailUnresolved(data.subject)) return "Replace missing fields in brackets. Keep approved link codes on separate lines.";
  if (data.body.length > 30000 || /[\x00-\x08\x0b-\x1f\x7f]/.test(data.body)) return "Use plain text up to 30,000 characters.";
  if (method === "plain" && (data.cc.length || data.bcc.length)) return "Choose a formatted draft to use Cc or Bcc.";
  return "";
}

function paintEmail(){
  var draft = _emailDraft;
  if (!draft || draft.busy) return null;
  var data = emailInputs(draft), method = em("Method").value;
  em("Inspection").hidden = !draft.template.usesInspectionNotes || em("Body").value.indexOf(INSPECTION_NOTES_PROMPT) < 0;
  var rendered = emailRender(data.body), issue = emailIssue(data, rendered, method);
  var plan = method === "plain" && !issue ? planEmail(data.to, data.subject, rendered.plain) : null;
  if (plan && plan.url.length > CONFIG.EMAIL_MAX_LINK) issue = "Too many recipients for a mail link. Choose a formatted draft.";
  em("Privacy").hidden = data.to.length + data.cc.length < 2;
  em("Open").disabled = !!issue;
  em("Open").textContent = {open: "Open Outlook draft", download: "Download draft", plain: "Open plain draft"}[method];
  var notice = {open: "Check the draft and signature in Outlook. Only you can send it.",
    download: "Open the file in Outlook. Delete your downloaded copy when finished.",
    plain: plan && plan.copyText ? "Long message. Plain text needs a paste. Choose a formatted draft to avoid it." :
      "Check the plain text before sending. Some characters may change."}[method];
  if (data.bcc.length && method === "download") notice += " The file includes Bcc addresses. Do not share the file.";
  em("Notice").textContent = issue || notice;
  em("Notice").classList.toggle("em-alert", !!issue);
  return issue ? null : {data: data, method: method, plan: plan};
}

function emailBusy(busy){
  _emailDraft.busy = busy;
  document.querySelectorAll("#emailDialog .em-edit input, #emailDialog .em-edit textarea, #emailDialog select, #emailDialog button")
    .forEach(function(el){ el.disabled = busy; });
}

function emailResult(draft, msg, failed){
  if (_emailDraft !== draft) return;
  emailBusy(false);
  em("Notice").textContent = msg;
  em("Notice").classList.toggle("em-alert", !!failed);
  // Avoid duplicate drafts on a second click. A change enables another try.
  em("Open").disabled = true;
  em("Cancel").textContent = "Close";
  em("Cancel").focus();
}

function deliverEmail(){
  var draft = _emailDraft, result = paintEmail();
  if (!result) return;
  if (draft.rt !== reviewType() || STATE.byId.get(draft.permit.record_id) !== draft.permit ||
      emailChoices(draft.rt, draft.permit).indexOf(draft.template) < 0) {
    em("Notice").textContent = "This record changed. Copy any edits you need, then reopen Contacts to check the latest details.";
    em("Notice").classList.add("em-alert");
    em("Open").disabled = true;
    return;
  }
  emailBusy(true);
  if (result.plan) {
    openMailDraft(result.plan, function(how){
      emailResult(draft, how === "copied" ? "Message copied. Replace the paste note in Outlook with Ctrl+V." :
        how === "not copied" ? "The message could not be copied. Check for missing text or download the draft." :
        "Check your mail app. Confirm the recipients and message before sending.", how === "not copied");
    });
    return;
  }
  var controller = new AbortController();
  var timer = setTimeout(function(){ controller.abort(); }, 15000);
  em("Notice").textContent = "Preparing your draft…";
  fetch("/email-draft", {method: "POST", cache: "no-store", mode: "same-origin", redirect: "error",
    headers: {"Content-Type": "application/json", "X-Permit-Dashboard": "draft-" + result.method},
    body: JSON.stringify(result.data), signal: controller.signal}).then(function(response){
      if (!response.ok) throw new Error("draft");
      if (result.method === "open") return response.text().then(function(text){
        if (text !== "ok") throw new Error("unexpected response");
        emailResult(draft, "Check Outlook. If no draft appears, choose Download email file.");
      });
      if (!/^message\/rfc822/i.test(response.headers.get("Content-Type") || "")) throw new Error("unexpected response");
      return response.blob().then(function(blob){
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "Permit-draft.eml";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function(){ URL.revokeObjectURL(a.href); }, 60000);
        emailResult(draft, "Check Downloads. Open the file in Outlook and delete your copy when finished.");
      });
    }).catch(function(){
      emailResult(draft, "Could not confirm the draft. Check Outlook and Downloads first, then change the opening method or reopen Contacts.", true);
    }).finally(function(){ clearTimeout(timer); });
}

function wireEmail(){
  var dialog = document.getElementById("emailDialog");
  em("Link").innerHTML = Object.keys(CONFIG.EMAIL_LINKS).map(function(k){
    return '<option value="' + esc(k) + '">' + esc(CONFIG.EMAIL_LINKS[k][0]) + '</option>';
  }).join("");
  dialog.addEventListener("input", function(ev){ if (ev.target !== em("Link")) paintEmail(); });
  dialog.addEventListener("cancel", function(ev){ if (_emailDraft && _emailDraft.busy) ev.preventDefault(); });
  dialog.addEventListener("close", function(){
    _emailDraft = null;
    em("People").replaceChildren();
    ["Subject", "Body", "Signature"].forEach(function(k){ em(k).value = ""; });
    em("Inspection").hidden = em("UseNotes").hidden = true;
    ["Context", "Contacts", "Notice", "InspectionText", "InspectionStatus"].forEach(function(k){ em(k).textContent = ""; });
    em("Cancel").textContent = "Cancel";
  });
  em("Cancel").onclick = em("Close").onclick = function(){ dialog.close(); };
  em("Open").onclick = deliverEmail;
  em("UseNotes").onclick = function(){
    var body = em("Body");
    body.value = body.value.split(INSPECTION_NOTES_PROMPT).join(em("InspectionText").textContent);
    body.focus();
    paintEmail();
  };
  em("Insert").onclick = function(){
    var body = em("Body");
    body.setRangeText("\n{" + em("Link").value + "}\n", body.selectionStart, body.selectionEnd, "end");
    body.focus();
    paintEmail();
  };
  em("Save").onclick = em("Forget").onclick = function(){
    var clear = this === em("Forget") || !em("Signature").value.trim();
    try {
      if (clear) { localStorage.removeItem(EMAIL_SIGNATURE_KEY); em("Signature").value = ""; }
      else localStorage.setItem(EMAIL_SIGNATURE_KEY, em("Signature").value.trim());
      em("Saved").textContent = clear ? "Signature cleared." : "Saved in this dashboard profile.";
    } catch (e) { em("Saved").textContent = "Storage unavailable. Your saved signature could not be changed."; }
    paintEmail();
  };
}
