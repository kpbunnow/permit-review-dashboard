// ============================================================================
// FULL DETAILS: RECORD PROGRESS AND RELATED RECORDS (PI5, PI7)
// ============================================================================
// Progress is what the loaded reports say happened, what is open now with the
// evidence for it, and the one step that follows by the permit's workflow.
// Accela keeps more history than these reports send, so the section says it is
// not complete: a date that is not reported is said to be missing, never worked
// out, and a step nobody reported is left out, never called done.

// {state: "done" | "aside" | "now" | "next", label, date, text, facts: [{ok, text}]}.
// ok: true (met), false (still in the way) or null (cannot be relied on now).
function progressStep(state, label, date, text, facts){
  return {state: state, label: label, date: date || null, text: text || "", facts: facts || []};
}

// The evidence at Permit Issuance: every reason still in the way, in the
// decision's own words (issuanceReasons), and what is met.
function issuanceProgressFacts(p){
  var t = p.iss_tasks[0], e = t.evidence, unsure = p.iss_conflict || identityConflict(p);
  if (unsure) return [{ok: null, text: "The reports disagree on this record. Verify in Accela"}];
  if (!issuanceDataCurrent()) return [{ok: null, text: "The issuance data is not current"}];
  var against = t.reasons.map(function(r){ return {ok: false, text: r.text}; });
  if (t.reasons.some(function(r){ return r.label === "Inconsistent data"; })) return against;
  return against.concat([
    [e.balance === 0, "Balance $0"], [e.feeNew === 0, "Every fee is invoiced"], [e.holds === 0, "No holds"],
    [e.otherOpenCount === 0, "No other open tasks"], [e.needsProfessional && e.professionals > 0, "Licensed professional listed"],
    [e.buildingCount > 0 && !issuanceBuildingReasons(e).length, "Linked building permit issued"]
  ].filter(function(f){ return f[0]; }).map(function(f){ return {ok: true, text: f[1]}; }));
}

// A review's step, from its own status: what the card at issuance is called
// says nothing of the review.
function reviewStep(p, track, spec){
  var status = clean(p[spec.prefix + "_status"]), date = p[spec.prefix + "_status_date"], label = spec.label;
  if (!p[spec.present] || (track === "plan" && suppressesPlanTrack(p.record_id))) return null;
  if (!status) return tasksFor(p, track).length && !p.ready ? progressStep("now", label, null, "Not started") : null;
  var cat = taskCategory(status, track)[0], task = tasksFor(p, track).filter(function(t){ return t.id === spec.id; })[0];
  // Accela still has the task open: not done, whatever its status says.
  if ((cat === null || cat === CAT_REV_DONE) && task && reviewTaskOpen(p, task))
    return progressStep("now", label, date, status + ", task still open in Accela");
  if (cat === CAT_REV_DONE) return progressStep("done", label, date, status + (date ? "" : ", date not reported"));
  // Withdrawn or Not Required: nothing was done, and nothing is waited for.
  if (cat === null) return progressStep("aside", label, null, status);
  return progressStep("now", label, date, status);
}

function recordProgress(p){
  var out = [], item = p.isd_item, cof = p.cof_item, now = STATE.today;
  function add(s){ if (s) out.push(s); }
  var filed = p.has_itk && p.itk_item ? p.itk_item.filed : p.iss_filed;
  var received = filed || (p.from_task_list ? null : p.intake_date);
  if (received) add(progressStep("done", filed ? "Filed" : p.has_lu && !p.main_intake ? "Opened" : "Intake", received));
  if (p.has_itk && p.itk_item) add(progressStep("now", "Intake", p.itk_item.date, p.itk_item.status || "No status set"));
  ["plan", "zon", "hist"].forEach(function(track){
    REVIEW_TRACKS[track].tasks.forEach(function(spec){ add(reviewStep(p, track, spec)); });
  });
  if (p.has_lu) landProgress(p).forEach(add);
  if (p.has_iss && p.iss_tasks && p.iss_tasks[0])
    add(progressStep("now", p.iss_tasks[0].label, p.iss_tasks[0].date, "", issuanceProgressFacts(p)));
  else if (p.ready) add(progressStep("now", "Permit Issuance", null, "", [{ok: null, text: "No issuance information for this permit"}]));
  var issued = item && item.date || cof && cof.issued;
  if (issued) add(progressStep("done", "Issued", issued));
  if (item) {
    var f = issuedInspectionFacts(item, now), last = f.known && issuedLastParts(f);
    if (last) add(progressStep("done", "Latest Inspection", f.last.date, [last.type, last.result].filter(Boolean).join(": ") + (f.last.date ? "" : ", date not reported")));
    else if (f.known) add(progressStep("now", "Inspections", null, "None completed"));
    if (f.known && f.next && f.next.booked) add(progressStep("next", "Next Inspection", f.next.date, f.next.date ? "Scheduled" : "Scheduled, date not reported"));
  }
  if (cof) add(progressStep("now", "Certificate Of Occupancy", cof.coTask.start, "", !certificateDataCurrent(STATE.reports || {}, new Date()) ?
    [{ok: null, text: "The certificate data is not current"}] :
    cof.openItems.map(function(text){ return {ok: false, text: text}; }).concat(cof.manualChecks.map(function(text){ return {ok: null, text: "Check by hand: " + text}; }))));
  // The step that always follows these reviews (Accela's own workflow).
  if (!issued && !p.ready && !p.has_iss && ((p.has_plan && !suppressesPlanTrack(p.record_id)) || (p.has_zon && !isLetterPermit(p.record_id))))
    add(progressStep("next", "Permit Issuance", null, ""));
  // What is done, what is open, what comes next; each in the order above.
  return ["done", "aside", "now", "next"].reduce(function(all, state){ return all.concat(out.filter(function(s){ return s.state === state; })); }, []);
}

// A Site Plan record: its agencies in one step, its other tasks one by one.
function landProgress(p){
  var r = landReadinessFor(p), parent = CONFIG.LAND_USE.AGENCY_PARENT_TASK, name = collapse(parent), done = [], open = [];
  (p.lu_tasks || []).forEach(function(t){
    if (collapse(t.parent) === name || collapse(t.task) === name || landUseSpareStep(t, p)) return;
    if (taskCompleted(t)) done.push(progressStep("done", t.task || "Task without a name", t.date, (t.status || "Complete") + (t.date ? "" : ", date not reported")));
    else if (landUseTaskOpen(t)) open.push(progressStep("now", t.task || "Task without a name", t.date, t.status || "Not started"));
  });
  done.sort(function(a, b){ return (a.date || 0) - (b.date || 0); });
  // Finished only when its own row says so: the queries leave out a parent that is
  // no longer active, and an absent row proves nothing (landReadiness).
  var said = (p.lu_tasks || []).some(function(t){ return collapse(t.task) === name && taskCompleted(t); }), unsure = r.check ? r.problems.slice() : [];
  if (r.total && !unsure.length && !r.parentId && !said) unsure.push("The report does not say this task is finished");
  if (r.total) open.push(progressStep(!r.unfinished.length && !r.parentId && !r.check && said ? "done" : "now", parent, r.since, r.completed + " of " + r.total + " agency reviews complete",
    unsure.map(function(text){ return {ok: null, text: text.replace(/\.$/, "")}; })));
  return done.concat(open);
}

var PROGRESS_MARKS = {done: ["\u2713", "Done"], aside: ["\u2013", "Set aside"], now: ["\u25cf", "Open now"], next: ["\u25cb", "Comes next"]};
var PROGRESS_FACT_MARKS = {"true": ["\u2713", "Met", "is-met"], "false": ["!", "Still needed", "is-open"], "null": ["?", "Cannot be confirmed", "is-unsure"]};
function progressMark(m, cls){ return '<span class="pg-mark' + (cls ? " " + cls : "") + '"><span aria-hidden="true">' + m[0] + '</span><span class="visually-hidden">' + m[1] + ': </span></span>'; }
// Where it comes from (R7): the reports that have this record, when they were
// loaded (the oldest; no report says how old its data is), and any that is not
// current now.
function progressSourceText(p, ctx){
  var from = recordSources(p).filter(function(s){ return REPORT_SOURCES[s] && ctx.reports[s] && ctx.reports[s].at; });
  if (!from.length) return "Accela has the full history.";
  var old = from.filter(function(s){ return intelSourceState(s, ctx) !== "current"; });
  function names(list){ return list.map(function(s){ return REPORT_SOURCES[s].label; }).join(", "); }
  return "Loaded " + freshTime(new Date(Math.min.apply(null, from.map(function(s){ return +new Date(ctx.reports[s].at); }))), ctx.now ? new Date(ctx.now) : new Date()) +
    " from " + names(from) + "." + (old.length ? " Not current: " + names(old) + "." : "") + " Accela has the full history.";
}
function progressHtml(p){
  return '<ol class="pg-list">' + recordProgress(p).map(function(s){
    return '<li class="pg-step is-' + s.state + '">' + progressMark(PROGRESS_MARKS[s.state]) + '<div><strong>' + esc(s.label) + '</strong>' +
      (s.text ? ' <span class="pg-text">' + esc(s.text) + '</span>' : '') + (s.date ? ' <span class="pg-date">' + esc(fmtDate(s.date)) + '</span>' : '') +
      (s.facts.length ? '<ul class="pg-facts">' + s.facts.map(function(f){
        var m = PROGRESS_FACT_MARKS[String(f.ok)];
        return '<li>' + progressMark(m, m[2]) + issuanceTextHtml(p, f.text) + '</li>';
      }).join("") + '</ul>' : '') + '</div></li>';
  }).join("") + '</ol><p class="rd-note">' + esc(progressSourceText(p, intelContext(new Date(), STATE.reports || {}))) + '</p>';
}

// --- Related records (PI7) --------------------------------------------------
// Six kinds of relationship, by evidence, never a percentage. Only the first is
// a fact of Accela; no other completes a requirement or says "its permit".
var RELATION_KINDS = {
  linked:       "Linked in Accela",
  place:        "Same parcel and address",
  parcel:       "Same parcel only",
  address:      "Same address only",
  conflicting:  "Parcel and address disagree",
  insufficient: "Location not certain"
};
// The place words of the 7.59 match (SITE_APPROVAL_PLACES), as one of the six.
function relationOfPlace(place){
  var P = SITE_APPROVAL_PLACES;
  return place === P["parcel and address"] ? "place" : place === P["parcel, address unclear"] ? "parcel" :
    place === P["address, no parcel to compare"] ? "address" :
    place === P["parcel, another address"] || place === P["address, another parcel"] ? "conflicting" : "insufficient";
}
// The Site Plan records at a building permit's location: the same answer the
// Site Plan side shows, read from the permit. Built once for each snapshot.
var _sitePlansOf = {permits: null, index: null};
function sitePlansAt(p){
  if (_sitePlansOf.permits !== STATE.permits) {
    var index = new Map();
    (STATE.permits || []).forEach(function(s){
      if (!s.site_approvals) return;
      ["approved", "check", "older"].forEach(function(kind){
        s.site_approvals[kind].forEach(function(a){
          if (!index.has(a.id)) index.set(a.id, []);
          index.get(a.id).push({site: s, key: a.key, relation: relationOfPlace(a.place)});
        });
      });
    });
    _sitePlansOf = {permits: STATE.permits, index: index};
  }
  if (identityConflict(p)) return [];
  // The number alone is not the permit: every reported part of its key must agree.
  return (_sitePlansOf.index.get(p.record_id) || []).filter(function(x){
    return [p.accela_id1, p.accela_id2, p.accela_id3].every(function(part, i){ return !!part && part === x.key[i]; });
  });
}
// [{html, id, relation, status, about}] : linked building permits first, then the inferred ones.
function relatedRecords(p){
  // Two reports disagree on which record this is: nothing is known to be linked to it.
  if (identityConflict(p)) return [];
  var seen = {}, out = [], iss = issuanceFactTask(p);
  (iss && issuanceBuildings(iss.evidence.buildings) || []).concat(p.has_itk && p.itk_item && p.itk_item.buildings || []).forEach(function(b){
    if (seen[b.id]) return;
    seen[b.id] = true;
    out.push({id: b.id, link: relatedPermitLinkHtml(b), relation: "linked", status: b.status, about: "Building permit"});
  });
  sitePlansAt(p).forEach(function(x){
    out.push({id: x.site.record_id, link: permitNumberHtml(x.site.record_id, x.site), relation: x.relation, status: x.site.lu_record_status || "", about: x.site.description || "Site Plan"});
  });
  return out;
}
function relatedRecordsHtml(p){
  var list = relatedRecords(p), inferred = list.some(function(r){ return r.relation !== "linked"; });
  return (inferred ? '<p class="dr-note">The same place is not always the same project. Confirm in Accela.</p>' : '') +
    '<div class="rd-wrap"><table class="rd-table related-records"><thead><tr><th scope="col">Record</th><th scope="col">Description</th><th scope="col">Record Status</th><th scope="col">Relationship</th></tr></thead><tbody>' +
    list.map(function(r){
      return '<tr><th scope="row">' + r.link + '</th><td data-label="Description">' + esc(r.about) + '</td><td data-label="Record Status">' + esc(r.status || "Not reported") +
        '</td><td data-label="Relationship">' + (r.relation === "linked" ? '<strong>' + esc(RELATION_KINDS.linked) + '</strong>' : esc(RELATION_KINDS[r.relation]) + ', not linked in Accela') + '</td></tr>';
    }).join("") + '</tbody></table></div>';
}
