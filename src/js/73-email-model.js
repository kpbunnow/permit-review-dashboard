// ============================================================================
// EMAIL MODEL — build only for an open contact panel or draft.
// ============================================================================
function emailFields(p, scope){
  // A description pasted into Accela may itself contain a link code. Only
  // staff edits and the template may insert links. Treat source braces as text.
  function literal(s){ return clean(s).replace(/\{/g, "(").replace(/\}/g, ")"); }
  var addr = literal(p.address) || "[ADDRESS]", work = literal(p.description);
  // The intake record owns its fee. Never borrow an amount from another view.
  var raw = scope === "intake" ? p.itk_item && p.itk_item.balance : p.balance_due;
  var amount = formatBalance(raw);
  return {
    record: literal(p.record_id), address: addr, work: work || "[DESCRIPTION]",
    summary: addr + " " + literal(p.record_id) + (work ? " - " + work : ""),
    team: CONFIG.HISTORIC.PRESERVATION_EMAIL, phone: CONFIG.HISTORIC.PRESERVATION_PHONE,
    paymentSection: amount ? EMAIL_WORDING.payment.replace("{amount}", amount) : ""
  };
}

function emailTemplate(id, scope, label, wording, rule){
  var t = {id: id, label: label || "Blank email", wording: wording, rule: rule};
  if (scope) t.scope = scope;
  if (wording === "historic") t.longMessage = true;  // Legacy link transport length check.
  // An unknown wording key must never produce a blank approval draft.
  if (wording && !Array.isArray(EMAIL_WORDING[wording])) t.unavailable = "Wording not approved yet";
  t.subjectFn = function(p){
    return [p.record_id, clean(p.address), label].filter(Boolean).join(" - ").replace(/[\r\n]+/g, " ");
  };
  t.editor = function(p){
    var fields = emailFields(p, scope);
    if (t.unavailable) return "";
    return (EMAIL_WORDING[wording] || []).map(function(line){
      return line.replace(/\{(\w+)\}/g, function(token, key){
        return Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : token;
      });
    }).filter(Boolean).join("\n\n");
  };
  t.body = function(p){ return emailRender(t.editor(p)).plain; };
  return t;
}

// First applicable approved entry is suggested. Keep a neutral option when
// a queue has no wording or the workflow does not justify a status claim.
var EMAIL_TEMPLATES = [
  emailTemplate("in_line", "", "In Line For Review", "acceptance", "waiting"),
  emailTemplate("addl_info", "", "Additional Information Needed", "pending"),
  emailTemplate("approved", "", "Plans Approved", "pending"),
  emailTemplate("reminder", "", "Issue Permit Reminder", "reminder", "issue"),
  emailTemplate("main_blank", ""),
  emailTemplate("historic_instructions", "hist", "Historic or Landmark Application Instructions", "historic"),
  emailTemplate("lu_blank", "lu"),
  emailTemplate("intake_in_line", "intake", "In Line For Review", "acceptance", "intake"),
  emailTemplate("intake_blank", "intake"),
  emailTemplate("needinfo_request", "request", "Additional Information Needed", "pending"),
  emailTemplate("request_blank", "request"),
  emailTemplate("other_blank", "other"),
  emailTemplate("issuance_blank", "issuance"),
  emailTemplate("issued_blank", "issued")
];

// Reviewed Studio exports are additional choices. A template for a single
// view must never become the default or leak into another view sharing its scope.
function projectEmailTemplate(item){
  var scope = templateScopeFor(item.view);
  var t = emailTemplate("studio_" + item.id, scope, item.name, "", item.rule === "manual" ? "" : item.rule);
  t.view = item.view;
  function fill(text, p){
    var fields = emailFields(p, scope);
    fields.request = "[REQUEST]";
    return text.replace(/\{([a-zA-Z]+)\}/g, function(token, key){
      return Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : token;
    });
  }
  t.subjectFn = function(p){ return fill(item.subject, p).replace(/[\r\n]+/g, " "); };
  t.editor = function(p){ return fill(item.body, p).replace(/\n{3,}/g, "\n\n").trim(); };
  return t;
}

var ALL_EMAIL_TEMPLATES = EMAIL_TEMPLATES.concat(@@PROJECT_TEMPLATES@@.map(projectEmailTemplate));

function templateScope(t){ return t.scope || "main"; }

function templateOfferedFor(t, p){
  if (!p) return false;
  if (t.view && identityConflict(p)) return false;
  if (t.rule && (p.has_isd || identityConflict(p))) return false;
  if (t.rule === "intake") return intakeQueue(p) === "intake" && !p.has_iss && !p.ready;
  if (t.rule === "waiting") return !p.ready && !p.has_iss;
  if (t.rule === "issue") {
    var verdict = issuanceVerdict(p);
    return !!verdict && (verdict.sub === SUB_ISS_READY || verdict.sub === SUB_ISS_BALANCE);
  }
  if (t.scope === "hist") return !!p.has_hist;
  if (t.scope === "lu") return !!p.has_lu;
  if (t.scope === "intake" || t.scope === "request" || t.scope === "other") return !!p.has_itk;
  if (t.scope === "issued") return !!p.has_isd;
  if (t.scope === "issuance") return !!p.has_iss;
  return true;
}

function emailChoices(rt, p){
  var member;
  return ALL_EMAIL_TEMPLATES.filter(function(t){
    if (t.view) {
      if (t.view !== rt) return false;
      if (p && member === undefined) member = permitInReviewType(p, rt);
      if (p && !member) return false;
    }
    if (templateScope(t) !== templateScopeFor(rt) || (p && !templateOfferedFor(t, p))) return false;
    if (p && t.rule === "waiting") {
      var tasks = tasksFor(p, trackFor(rt));
      return tasks.length && tasks.every(function(task){ return task.cat === CAT_IN_LINE; });
    }
    return true;
  });
}

function defaultTemplate(rt, p){
  return emailChoices(rt || REVIEW_TYPES[0].id, p).filter(function(t){ return !t.unavailable; })[0] || null;
}

function emailRender(body){
  var plain = [], html = [], invalid = false;
  body.split("\n").forEach(function(line){
    var match = line.trim().match(/^\{(\w+)\}$/);
    var link = match && Object.prototype.hasOwnProperty.call(CONFIG.EMAIL_LINKS, match[1]) && CONFIG.EMAIL_LINKS[match[1]];
    if (link) {
      plain.push(link[0] + "\n" + link[1]);
      html.push('<a href="' + esc(link[1]) + '" target="_blank" rel="noopener noreferrer">' + esc(link[0]) + '</a>');
    } else {
      if (emailUnresolved(line)) invalid = true;
      plain.push(line);
      html.push(/:$/.test(line) ? "<strong>" + esc(line) + "</strong>" : esc(line));
    }
  });
  return {plain: plain.join("\n"), html: html.join("<br>"), invalid: invalid};
}

function emailUnresolved(s){
  return /[{}]|\[(?:ADDRESS|BALANCE|DESCRIPTION|REQUEST|RECORD_ID|PERMIT NUMBER|RECORD NUMBER)\]/i.test(s);
}
