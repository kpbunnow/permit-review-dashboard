// ============================================================================
// EMAIL MODEL — build only for an open contact panel or draft.
// ============================================================================
var INSPECTION_NOTES_PROMPT = "[ENTER LAST INSPECTION NOTES]";

// The summary and Full details can be fetched at different times. Never
// substitute an older comment, even for the same inspection type and date.
function emailInspectionNotes(p, summary, entry){
  if (!summary || !summary.known || !summary.done || !summary.lastId || !summary.lastDate ||
      entry.source !== "server" || entry.freshness !== "live" || entry.nextCursor) return "";
  var rows = inspectionRows(p, entry.rows), latest = rows[0];
  if (!latest || rows.length !== summary.done || clean(latest.InspectionId) !== summary.lastId ||
      rows.some(function(r, i){ return i && clean(r.InspectionId) === summary.lastId; }) ||
      fmtDate(parseDate(latest.InspectionDate)) !== fmtDate(summary.lastDate) ||
      clean(latest.InspectionType) !== summary.lastType || clean(latest.Result) !== summary.lastResult) return "";
  // A result comment is plain text, never a project link or field code.
  return clean(latest.ResultComment).replace(/\r\n?/g, "\n").replace(/\{/g, "(").replace(/\}/g, ")");
}

// Each email template scope, declared once (refactoring plan R5, 7.12):
//   present  the record flag a template of this scope needs (none: any permit)
//   record   the record item its fields and balance are read from (intake
//            and issued scopes); without one, the issued or intake item a
//            permit happens to have fills the record fields
//   balance  "evidence": the verified issuance evidence while it is current;
//            otherwise the record item's balance, or the main report's.
// A view names its scope with templateScope; viewDeclarationProblems checks it.
var TEMPLATE_SCOPES = {
  main: {},
  hist: {present: "has_hist"},
  lu: {present: "has_lu"},
  intake: {present: "has_itk", record: "itk_item"},
  request: {present: "has_itk", record: "itk_item"},
  other: {present: "has_itk", record: "itk_item"},
  issued: {present: "has_isd", record: "isd_item"},
  certificates: {present: "has_cof", record: "cof_item"},
  issuance: {present: "has_iss", balance: "evidence"}
};
function templateScopeDef(scope){
  return Object.prototype.hasOwnProperty.call(TEMPLATE_SCOPES, scope) ? TEMPLATE_SCOPES[scope] : TEMPLATE_SCOPES.main;
}

// The day the record was filed (Site Plan: opened), or null when no loaded
// report gives it. Never p.intake_date, the start of an age: it can be the
// Intake task's status date or the earliest task date of a Zoning Letter
// (TRIAL-92). Reports that disagree on the record give none.
function filingDate(p, scopeDef){
  if (identityConflict(p)) return null;
  if (scopeDef.record === "itk_item") return p.itk_item && p.itk_item.filed;
  return p.iss_filed || p.lu_opened || (p.itk_item && p.itk_item.filed) || null;
}

function emailFields(p, scope){
  // A description pasted into Accela may itself contain a link code. Only
  // staff edits and the template may insert links. Treat source braces as text.
  function literal(s){ return clean(s).replace(/\{/g, "(").replace(/\}/g, ")"); }
  var addr = literal(p.address) || "[ADDRESS]", work = literal(p.description);
  // Never borrow a fee from a different queue when this source omits it.
  var sd = templateScopeDef(scope);
  var issued = p.isd_item, inspections = issued && issued.insp;
  var record = sd.record ? p[sd.record] : issued || p.itk_item;
  var evidence = !p.iss_conflict && p.iss_tasks && p.iss_tasks.length === 1 && p.iss_tasks[0].evidence;
  // A review view at Permit Issuance: the amount on its row (7.58), never an
  // older one. Historic and Site Plan rows show the report's, as their emails do.
  var raw = p.ready && (scope || "main") === "main" ? issuanceAmount(p) : p.balance_due;
  if (sd.record) raw = record && record.balance;
  else if (sd.balance === "evidence") raw = evidence && issuanceDataCurrent() ? evidence.balance : null;
  var amount = formatBalance(raw);
  function detail(value, name){ return literal(value) || "[ENTER " + name + "]"; }
  if (!inspections || !inspections.known) inspections = {};
  return {
    amount: amount || (/^\$?0+(?:\.0+)?$/.test(clean(raw)) ? "$0.00" : "[BALANCE]"),
    filed: detail(fmtDate(filingDate(p, sd)), "FILED DATE"),
    issued: detail(fmtDate(issued && issued.date), "ISSUE DATE"),
    permitType: detail(record && record.type, "PERMIT TYPE"),
    recordStatus: detail(record && (record === issued ? record.status : record.recordStatus), "RECORD STATUS"),
    historicDistrict: detail(p.hist_district, "DISTRICT"),
    designation: detail(p.hist_designation, "DESIGNATION"),
    lastInspection: detail(fmtDate(inspections.lastDate), "LAST INSPECTION DATE"),
    inspectionType: detail(inspections.lastType, "INSPECTION TYPE"),
    inspectionResult: detail(inspections.lastResult, "INSPECTION RESULT"),
    nextInspection: detail(fmtDate(inspections.nextDate), "NEXT INSPECTION DATE"),
    record: literal(p.record_id), address: addr, work: work || "[DESCRIPTION]",
    summary: addr + " " + literal(p.record_id) + (work ? " - " + work : ""),
    team: CONFIG.HISTORIC.PRESERVATION_EMAIL, phone: CONFIG.HISTORIC.PRESERVATION_PHONE,
    paymentSection: amount ? EMAIL_WORDING.payment.replace("{amount}", amount) : ""
  };
}

function emailTemplate(id, scope, label, wording, rule){
  var t = {id: id, label: label || "Blank Email", wording: wording, rule: rule};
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
  emailTemplate("issued_blank", "issued"),
  emailTemplate("certificates_blank", "certificates")
];

// Reviewed Studio exports are additional choices. A template for a single
// view must never become the default or leak into another view sharing its scope.
// It can also name one filter of its view (7.71, D-104): `rule` is then a
// status card, a Needs Review choice or a Queue choice, written as the codes
// of tools/make_email_places.cjs.
var TEMPLATE_CARDS = {card_inline: CAT_IN_LINE, card_review: CAT_NEEDS_REV, card_applicant: CAT_ON_APPL,
  card_done: CAT_REV_DONE, card_ready: CAT_READY, card_other: CAT_OTHER};
var TEMPLATE_SUBS = {sub_under: SUB_UNDER, sub_received: SUB_REV_RECEIVED};

// Would the list of this view show the record with only this filter chosen?
// Asked of the list's own tests (filteredTasks, taskCategoryMatches), so a
// template and the list cannot disagree.
function templateFilterMatches(rule, p, rt){
  var view = reviewTypeDef(rt), sub = TEMPLATE_SUBS[rule], card = sub ? CAT_NEEDS_REV : TEMPLATE_CARDS[rule];
  var preset = rule.indexOf("queue_") === 0 ? rule.slice(6) : "all";
  if (!card && preset === "all") return false;
  if (preset === "unassigned" && view.queueOf) preset = "online-unassigned";
  if (!viewRecordOpen(view, p)) return false;
  var f = {view: view, rt: rt, track: view.track, preset: preset, myReviewer: "", term: "",
    cats: card ? [card] : [], needSubs: sub ? [sub] : [], revs: [], taskGroups: [], landTaskType: "",
    openTasksOnly: filterReadsOpenTasks(view, preset)};
  var all = viewTasks(view, p, tasksFor(p, view.track));
  return filteredTasks(f, p, all).some(function(t){ return taskCategoryMatches(f, t); }) || listedWithoutTask(f, p, all);
}

// The views a template is offered in: one, the review views that share their
// messages ("all_reviews"), every queue of a tab, or every view of a section
// ("all_issue", "all_bcr").
function templateViews(place){
  if (place.indexOf("all_") !== 0) return [place];
  var of = place.slice(4);
  return REVIEW_TYPES.filter(function(v){ return of === "reviews" ? templateScopeFor(v.id) === "main" : v.id === of || v.queueOf === of || sectionOf(v.id) === of; })
    .map(function(v){ return v.id; });
}

function projectEmailTemplates(item){
  return templateViews(item.view).map(function(view, i, all){
    return projectEmailTemplate(all.length === 1 ? item : Object.assign({}, item, {view: view, id: item.id + "_" + view}));
  });
}

// An edited copy of a message above keeps its id, "dash_" and the message's
// own, and takes its place. It stays where it was, and so may stay the
// suggested one, only while it is offered on the same records and had
// approved wording before; otherwise it follows the others, like a new one.
var BUILT_IN_PLACES = {main: "all_reviews", hist: "hist", intake: "intake", request: "needinfo"};
function withProjectTemplates(builtIns, items){
  var last = items.slice(), out = [];
  builtIns.forEach(function(t){
    var own = items.filter(function(item){ return item.id === "dash_" + t.id; })[0];
    if (!own) { out.push(t); return; }
    if (!t.unavailable && own.rule === (t.rule || "manual") && own.view === BUILT_IN_PLACES[templateScope(t)]) {
      last.splice(last.indexOf(own), 1);
      projectEmailTemplates(own).forEach(function(n){ n.longMessage = t.longMessage; out.push(n); });
    }
    // The copy may reach fewer records (a filter, a record two reports
    // disagree on). Historic has no Blank Email of its own to fall back on.
    if (!builtIns.some(function(b){ return !b.wording && b.scope === t.scope; }))
      out.push(emailTemplate(t.scope + "_blank", t.scope));
  });
  return out.concat.apply(out, last.map(projectEmailTemplates));
}

function projectEmailTemplate(item){
  var scope = templateScopeFor(item.view);
  var t = emailTemplate("studio_" + item.id, scope, item.name, "", item.rule === "manual" ? "" : item.rule);
  t.view = item.view;
  // So does the message for a review in line, in the wording it replaces.
  var payOnline = item.rule === "intake" || (item.rule === "waiting" && /^dash_in_line/.test(item.id));
  t.usesInspectionNotes = item.body.indexOf("{inspectionNotes}") !== -1;
  function fill(text, p){
    var fields = emailFields(p, scope);
    fields.request = "[REQUEST]";
    fields.inspectionNotes = INSPECTION_NOTES_PROMPT;
    var view = reviewTypeDef(item.view);
    fields.review = view.queueLabel || view.queueSelfLabel || view.label;
    // The Intake wording asserts online payment is available. Other views
    // can state the amount without making that claim.
    if (!payOnline && fields.paymentSection) fields.paymentSection = "Balance due: " + fields.amount;
    return text.replace(/\{([a-zA-Z]+)\}/g, function(token, key){
      return Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : token;
    });
  }
  t.subjectFn = function(p){ return fill(item.subject, p).replace(/[\r\n]+/g, " "); };
  t.editor = function(p){ return fill(item.body, p).replace(/\n{3,}/g, "\n\n").trim(); };
  return t;
}

var ALL_EMAIL_TEMPLATES = withProjectTemplates(EMAIL_TEMPLATES, @@PROJECT_TEMPLATES@@);

function templateScope(t){ return t.scope || "main"; }

function templateOfferedFor(t, p){
  if (!p) return false;
  if (t.view && identityConflict(p)) return false;
  if (t.rule && identityConflict(p)) return false;
  // These three say how far a review is, which an issued permit is past. A
  // filter (templateFilterMatches) follows its list, Issued Permits' too.
  if (/^(?:waiting|issue|intake)$/.test(t.rule || "") && p.has_isd) return false;
  if (t.rule === "intake") return intakeQueue(p) === "intake" && intakeOnline(p.itk_item) && !p.has_iss && !p.ready;
  if (t.rule === "waiting") return !p.ready && !p.has_iss;
  if (t.rule === "issue") {
    var verdict = issuanceVerdict(p);
    return !!verdict && (verdict.sub === SUB_ISS_READY || verdict.sub === SUB_ISS_BALANCE);
  }
  var present = templateScopeDef(t.scope).present;
  if (present && !p[present]) return false;
  return !t.rule || templateFilterMatches(t.rule, p, t.view);
}

function emailChoices(rt, p){
  if (onlineUnavailable(reviewTypeDef(rt))) return [];
  var member;
  return ALL_EMAIL_TEMPLATES.filter(function(t){
    if (t.view) {
      if (t.view !== rt) return false;
      if (p && member === undefined) member = permitInReviewType(p, rt);
      // Site Plan's queues also list records with no open task, which are no
      // members of the view (listedWithoutTask): only a filter's own message.
      if (p && !member && !(t.rule && reviewTypeDef(rt).listsWithoutTask && !tasksFor(p, trackFor(rt)).length)) return false;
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
  return /[{}]|\[(?:ADDRESS|BALANCE|DESCRIPTION|REQUEST|RECORD_ID|PERMIT NUMBER|RECORD NUMBER|ENTER [A-Z ]+)\]/i.test(s);
}
