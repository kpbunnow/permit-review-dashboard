// ============================================================================
// EMAIL MODEL — build only for an open contact panel or draft.
//
// A field the dashboard cannot fill stays in brackets, highlighted in the draft
// (email_drafts._render). The last inspection's notes always do: they can hold
// private remarks, so staff copy what may be shared from Full Details.
// ============================================================================
var INSPECTION_NOTES_PROMPT = "[ENTER LAST INSPECTION NOTES]";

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
  // The certificate source covers permits outside the Issued Permits window.
  // Its task date can change on each status update. Only issued is the issue date.
  var issueDate = sd.record === "cof_item" ? record && record.issued : issued && issued.date;
  // A review view at Permit Issuance: the amount on its row (7.58), never an
  // older one. Historic and Site Plan rows show the report's, as their emails do.
  var raw = p.ready && (scope || "main") === "main" ? issuanceAmount(p) : p.balance_due;
  if (sd.record) raw = record && record.balance;
  else if (sd.balance === "evidence") raw = p.iss_tasks && p.iss_tasks.length === 1 ? currentIssuanceBalance(p) : null;
  var amount = formatBalance(raw);
  function detail(value, name){ return literal(value) || "[ENTER " + name + "]"; }
  if (!inspections || !inspections.known) inspections = {};
  return {
    amount: amount || (/^\$?0+(?:\.0+)?$/.test(clean(raw)) ? "$0.00" : "[BALANCE]"),
    filed: detail(fmtDate(filingDate(p, sd)), "FILED DATE"),
    issued: detail(fmtDate(issueDate), "ISSUE DATE"),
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

function emailTemplate(id, scope, label, rule){
  var t = {id: id, label: label || "Blank Email", rule: rule};
  if (scope) t.scope = scope;
  t.subjectFn = function(p){
    return [p.record_id, clean(p.address)].filter(Boolean).join(" - ").replace(/[\r\n]+/g, " ");
  };
  t.editor = function(){ return ""; };
  t.body = function(p){ return emailRender(t.editor(p)).plain; };
  return t;
}

// Every view keeps a Blank Email, for a record no template is meant for.
var EMAIL_TEMPLATES = [
  emailTemplate("main_blank", ""),
  emailTemplate("hist_blank", "hist"),
  emailTemplate("lu_blank", "lu"),
  emailTemplate("intake_blank", "intake"),
  emailTemplate("request_blank", "request"),
  emailTemplate("other_blank", "other"),
  emailTemplate("issuance_blank", "issuance"),
  emailTemplate("issued_blank", "issued"),
  emailTemplate("certificates_blank", "certificates")
];

// The templates themselves are the reviewed Studio export. One for a single
// view must never leak into another view sharing its scope.
// It can also name one filter of its view (7.71, D-104): `rule` is then a
// status card, a Needs Review choice or a Queue choice, written as the codes
// of tools/make_email_places.cjs.
var TEMPLATE_CARDS = {card_inline: CAT_IN_LINE, card_review: CAT_NEEDS_REV, card_applicant: CAT_ON_APPL,
  card_professional: CAT_NO_PROF, card_done: CAT_REV_DONE, card_ready: CAT_READY, card_other: CAT_OTHER};
var TEMPLATE_SUBS = {sub_under: SUB_UNDER, sub_received: SUB_REV_RECEIVED,
  sub_ready: SUB_ISS_READY, sub_balance: SUB_ISS_BALANCE, sub_verify: SUB_ISS_VERIFY, sub_professional: SUB_ISS_PROFESSIONAL};

// Would the list of this view show the record with only this filter chosen?
// Asked of the list's own tests (filteredTasks, taskCategoryMatches), so a
// template and the list cannot disagree.
function templateFilterMatches(rule, p, rt){
  var view = reviewTypeDef(rt), sub = TEMPLATE_SUBS[rule], card = sub ? subChipCard(sub) : TEMPLATE_CARDS[rule];
  var preset = rule.indexOf("queue_") === 0 ? rule.slice(6) : "all";
  if (!card && preset === "all") return false;
  if (preset === "unassigned" && view.queueOf) preset = "online-unassigned";
  if (!viewRecordOpen(view, p)) return false;
  var f = {view: view, rt: rt, track: view.track, preset: preset, myReviewer: "", term: "",
    cats: card ? [card] : [], needSubs: sub ? [sub] : [], revs: [], taskGroups: [], landTaskType: "",
    openTasksOnly: filterReadsOpenTasks(view, preset)};
  var all = viewTasks(view, p, tasksFor(p, view.track));
  return filteredTasks(f, p, all).some(function(t){
    // The list shows a balance without issuance evidence; a message asks for it only with that.
    return taskCategoryMatches(f, t) && (sub !== SUB_ISS_BALANCE || t.sub === sub);
  }) || listedWithoutTask(f, p, all);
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

// One template for each view an item reaches, in the order of the export.
function projectEmailTemplates(items){
  return [].concat.apply([], items.map(function(item){
    return templateViews(item.view).map(function(view, i, all){
      return projectEmailTemplate(all.length === 1 ? item : Object.assign({}, item, {view: view, id: item.id + "_" + view}));
    });
  }));
}

function projectEmailTemplate(item){
  var scope = templateScopeFor(item.view);
  var t = emailTemplate("studio_" + item.id, scope, item.name, item.rule === "manual" ? "" : item.rule);
  t.view = item.view;
  t.usesAmount = /\{amount\}/.test(item.subject + " " + item.body);
  function fill(text, p){
    var fields = emailFields(p, scope);
    fields.request = "[REQUEST]";
    fields.inspectionNotes = INSPECTION_NOTES_PROMPT;
    var view = reviewTypeDef(item.view);
    fields.review = view.queueLabel || view.queueSelfLabel || view.label;
    // The Intake wording asserts online payment is available. Other views
    // can state the amount without making that claim.
    if (item.rule !== "intake" && fields.paymentSection) fields.paymentSection = "Balance due: " + fields.amount;
    return text.replace(/\{([a-zA-Z]+)\}/g, function(token, key){
      return Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : token;
    });
  }
  t.subjectFn = function(p){ return fill(item.subject, p).replace(/[\r\n]+/g, " "); };
  t.editor = function(p){ return fill(item.body, p).replace(/\n{3,}/g, "\n\n").trim(); };
  return t;
}

var ALL_EMAIL_TEMPLATES = projectEmailTemplates(@@PROJECT_TEMPLATES@@).concat(EMAIL_TEMPLATES);

// Suggestions depend on the message's purpose, even after a Studio
// replacement. This never expands the set of templates offered to staff.
var ISSUE_REMINDER = "studio_t1981350196-1855480435-1981996322";
function suggestTemplate(t, p){
  if (t.usesAmount) {
    var v = issuanceVerdict(p);
    return !!v && v.sub === SUB_ISS_BALANCE && issuanceDataCurrent() && issuanceNumber(issuanceAmount(p)) > 0;
  }
  if (t.view === "hist" && t.rule === "card_inline") return true;
  if (t.view === "plan" && t.rule === "card_ready") return readyToIssueOrBalance(p) && !issuanceAskedText(p, SUB_ISS_BALANCE);
  if (["needinsp", "nextinsp", "failinsp", "expiring"].indexOf(t.view) < 0) return false;
  var now = new Date(), insp = p.isd_item && p.isd_item.insp;
  if (!insp || !insp.known || !["issued", "issuedInspections"].every(function(id){
    return coverageOwnCurrent((STATE.reports || {})[id], now, REPORT_SOURCES[id].contract || {});
  })) return false;
  var schedule = issuedSchedule(insp, now);
  return !schedule.booked && !schedule.unsure && (t.view !== "nextinsp" && t.view !== "failinsp" || !!insp.lastDate);
}

function readyToIssueOrBalance(p){
  var verdict = issuanceVerdict(p);
  return !!verdict && (verdict.sub === SUB_ISS_READY || verdict.sub === SUB_ISS_BALANCE);
}

function templateScope(t){ return t.scope || "main"; }

function templateOfferedFor(t, p){
  if (!p) return false;
  if (t.view && identityConflict(p)) return false;
  if (t.rule && identityConflict(p)) return false;
  // These three say how far a review is, which an issued permit is past. A
  // filter (templateFilterMatches) follows its list, Issued Permits' too.
  // Apply before suggesting or opening a draft, including a manual selection
  // left open when another source arrived.
  var beforeIssue = t.id === ISSUE_REMINDER || /^(?:waiting|issue|intake)$/.test(t.rule || "");
  if (beforeIssue && (p.has_isd || (p.cof_item && p.cof_item.issued))) return false;
  if (t.rule === "intake") return intakeQueue(p) === "intake" && intakeOnline(p.itk_item) && !p.has_iss && !p.ready;
  if (t.rule === "waiting") return !p.ready && !p.has_iss;
  if (t.rule === "issue") return readyToIssueOrBalance(p);
  if (t.id === ISSUE_REMINDER && issuanceStatusInDoubt(p)) return false;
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

function defaultTemplate(rt, p, offered){
  var choices = offered || emailChoices(rt || REVIEW_TYPES[0].id, p);
  var messages = choices.filter(function(t){ return t.view; });
  if (p && messages.length === 1 && suggestTemplate(messages[0], p)) return messages[0];
  return choices.find(function(t){ return !t.view; }) || null;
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

function emailPrompts(s){
  var names = (s.match(/\[(?:ADDRESS|BALANCE|DESCRIPTION|REQUEST|RECORD_ID|PERMIT NUMBER|RECORD NUMBER|ENTER [A-Z ]+)\]/gi) || []).map(function(token){
    return token.slice(1, -1).replace(/^ENTER /i, "").toLowerCase().replace(/_/g, " ");
  });
  return Array.from(new Set(names));
}
function emailUnresolved(s){
  return /[{}]/.test(s) || emailPrompts(s).length > 0;
}
