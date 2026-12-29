// ============================================================================
// CONTACT EMAIL: Create Email opens the draft in Outlook, shared by Contact and
// Full Details. 7.75 (maintainer, December 28, 2026): "I don't need the email
// preview window ... Just go straight to the Outlook generated email. The user
// can adjust it as needed". So nothing is asked here: the draft has everybody
// ticked in To and the chosen template's text. What the dashboard does not know
// stays in brackets, highlighted, to fill in there.
// ============================================================================

function sendSelectedEmails(btn, ev){
  // One draft: not the second click of a double-click, nor one while the first is on its way.
  if ((ev && ev.detail > 1) || btn.getAttribute("aria-busy") === "true") return;
  var last = btn.nextElementSibling;                          // what an earlier draft said
  if (last && last.classList.contains("email-note")) last.remove();
  var box = btn.closest(".cpanel"), rt = reviewType();
  var p = STATE.byId.get(btn.closest("[data-record-id]").getAttribute("data-record-id"));
  var picks = selectedRecipients(box);
  if (!p || !picks.length) {
    alert("Select at least one valid contact email address first.");
    return;
  }
  // The panel is drawn when it is opened. Never write to somebody a refresh has
  // since taken off this permit.
  var known = {};
  Object.values(p.contacts).concat(Object.values(p.designers)).forEach(function(c){
    splitEmails(c[2]).forEach(function(a){ known[a.toLowerCase()] = true; });
  });
  if (picks.some(function(a){ return !known[a.toLowerCase()]; })) {
    alert("The contacts of this record changed. Close and reopen this window or contact list, then choose the addresses again.");
    return;
  }
  var radio = box.querySelector('input[type=radio]:checked');
  var chosen = emailChoices(rt, p).filter(function(t){ return radio && radio.value === t.id; })[0];
  if (!chosen) { alert("This template is unavailable. Reopen Contacts and choose another template."); return; }
  var data = emailClean({to: picks, cc: [], bcc: [], subject: chosen.subjectFn(p), body: chosen.editor(p)});
  var issue = emailIssue(data);
  if (issue) { alert(issue); return; }
  deliverEmail(btn, data, emailNeedsFilling(data) ? " Fill in the parts in [BRACKETS] before you send it." : "");
}

// Report text can carry what the draft refuses (email_drafts.py): Windows line
// breaks and control characters in a description, or braces that are no link
// code. Until 7.75 the text box took the first away and staff could edit the rest.
function emailClean(data){
  function noBraces(s){ return s.replace(/\{/g, "(").replace(/\}/g, ")"); }
  var body = data.body.replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n").replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
  return {to: data.to, cc: data.cc, bcc: data.bcc,
    subject: noBraces(data.subject.replace(/[\x00-\x1f\x7f\u0085\u2028\u2029]+/g, " ")).trim(),
    body: body.split("\n").map(function(line){
      return emailRender(line).html.indexOf("<a ") === 0 ? line : noBraces(line);
    }).join("\n")};
}

function emailNeedsFilling(data){ return emailUnresolved(data.subject) || emailRender(data.body).invalid; }

function emailIssue(data){
  if (!data.to.length || data.to.length > 50) return "Select between 1 and 50 recipients.";
  var bad = data.to.filter(function(a){
    return a.length > 254 || !/^[a-z0-9_+'-]+(?:\.[a-z0-9_+'-]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(a);
  });
  if (bad.length) return "This address cannot be used: " + bad.join(", ") + ". Clear its box, then try again.";
  if (!data.subject || data.subject.length > 255 || data.body.length > 30000) return "This message is too long for a draft. Choose Blank Email and write it in Outlook.";
  return "";
}

// The outcome, in a line under the button that was pressed.
function emailSay(btn, text, failed){
  var note = btn.nextElementSibling;
  if (!note || !note.classList.contains("email-note")) {
    note = document.createElement("div");
    note.className = "email-note";
    note.setAttribute("role", "status");
    btn.insertAdjacentElement("afterend", note);
  }
  note.classList.toggle("email-note-failed", !!failed);
  note.textContent = text;
}

// The mail program's own compose link: plain text. For a page opened as a file,
// and when this computer could not open the formatted draft.
function plainEmail(btn, data, fill){
  var plan = planEmail(data.to, data.subject, emailRender(data.body).plain);
  if (plan.url.length > CONFIG.EMAIL_MAX_LINK) {
    emailSay(btn, "Too many recipients for one draft here. Choose fewer addresses and try again.", true);
    return;
  }
  openMailDraft(plan, function(how){
    emailSay(btn, how === "copied" ? "The message is copied. In the draft, replace the note with it (Ctrl+V)." + fill :
      how === "not copied" ? "The message may be cut short. Check the whole text in the draft." + fill :
      "Check Outlook for the draft." + fill, how === "not copied");
  });
}

function deliverEmail(btn, data, fill){
  // An Outlook draft in the desktop app, a file to open in Outlook in a browser.
  if (window.location.protocol === "file:") { plainEmail(btn, data, fill); return; }
  var open = inAppWindow(), controller = new AbortController();
  var timer = setTimeout(function(){ controller.abort(); }, 15000);
  btn.setAttribute("aria-busy", "true");
  emailSay(btn, "Opening the draft\u2026");
  fetch("/email-draft", {method: "POST", cache: "no-store", mode: "same-origin", redirect: "error",
    headers: {"Content-Type": "application/json", "X-Permit-Dashboard": open ? "draft-open" : "draft-download"},
    body: JSON.stringify(data), signal: controller.signal}).then(function(response){
      // This computer answered that it cannot open the draft, so there is none.
      if (open && (response.status === 409 || response.status === 503)) { plainEmail(btn, data, fill); return; }
      if (response.status === 400) {               // refused, so there is none: trying again cannot help
        emailSay(btn, "This message could not be made into a draft. Choose Blank Email and write it in Outlook, and use Report A Problem.", true);
        return;
      }
      if (!response.ok) throw new Error("draft");
      if (open) return response.text().then(function(text){
        if (text !== "ok") throw new Error("unexpected response");
        emailSay(btn, "Check Outlook for the draft." + fill);
      });
      if (!/^message\/rfc822/i.test(response.headers.get("Content-Type") || "")) throw new Error("unexpected response");
      return response.blob().then(function(blob){
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "Permit-draft.eml";
        a.addEventListener("click", function(ev){ ev.stopPropagation(); });   // keeps the contact panel open
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function(){ URL.revokeObjectURL(a.href); }, 60000);
        emailSay(btn, "Open Permit-draft.eml from Downloads, and delete the file when finished." + fill);
      });
    }).catch(function(){
      // Not known whether a draft opened: never make a second one unasked.
      emailSay(btn, "Could not confirm the draft. If Outlook does not show one, select Create Email again.", true);
    }).finally(function(){ clearTimeout(timer); btn.removeAttribute("aria-busy"); });
}
