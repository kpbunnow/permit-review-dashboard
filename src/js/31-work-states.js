// ============================================================================
// WORK STATES (6.89): what completed, active and outstanding work means
// ============================================================================
// One definition each, read by every reader and rule that sorts workflow
// tasks or inspections, instead of each keeping its own copy (they had
// drifted into five spellings of the same Y/N test). Display code asks these
// questions and decides only how the answer looks. The server's arrival
// modules share the inspection meanings (arrival_actuals inspection_*), and
// tests hold both, and the fixed queries, to them.
//
// Workflow tasks. Accela's flags are "Y" or "N"; anything else is unknown,
// and an unknown flag is never evidence (an "Approved" status is not a
// completed task: it can still be active, awaiting advance).

// true for "Y", false for "N", null otherwise.
function workflowFlag(value){
  var v = clean(value).toUpperCase();
  return v === "Y" ? true : v === "N" ? false : null;
}

// The four task fields every task reader builds from its Active / Complete
// columns: active/complete are explicit Y, *Known whether the source said.
function taskFlagFields(activeValue, completeValue){
  var a = workflowFlag(activeValue), c = workflowFlag(completeValue);
  return { active: a === true, activityKnown: a !== null, complete: c === true, completionKnown: c !== null };
}

// Completed: the source says the task is complete.
function taskCompleted(t){
  return !!t && t.completionKnown === true && t.complete === true;
}

// Reported as finished: the only work that may be folded away as completed.
// A source with completion flags decides by them alone, and a blank one is
// unknown, never finished. The review reports have no flag; there `byStatus`
// (is the review's own status a finished one?) is what they say.
function taskFinished(t, byStatus){
  return !!t && (t.completionKnown === undefined ? byStatus === true : taskCompleted(t));
}

// Active: the source says the task is active (whatever its completion).
function taskActive(t){
  return !!t && t.active === true;
}

// Outstanding (current work): explicitly active AND explicitly not complete.
// Missing flags never count (Site Plan's rule, roadmap R3).
function taskOutstanding(t){
  return taskActive(t) && t.completionKnown === true && t.complete === false;
}

// Set aside: explicitly inactive and not complete (context, not workload).
function taskSetAside(t){
  return !!t && t.activityKnown === true && !t.active && !t.complete;
}

// A task row still to be done in the live task list's sense: active and not
// explicitly complete (a row with no completion flag still counts there).
function taskRowOpen(row){
  return workflowFlag(row.Active) === true && workflowFlag(row.Complete) !== true;
}

// Inspections. Accela's result type, never the result's words: a "Partial
// Approval" is APPROVED, "No Access" is DENIED. "passed", "failed" or "".
function inspectionOutcome(resultType){
  var type = clean(resultType).toUpperCase();
  return type === "APPROVED" ? "passed" : type === "DENIED" ? "failed" : "";
}

// Where a permit's inspections stand, from its summary (59a-issued.js
// issuedInspectionSummary): "unknown" until the summary reports the permit,
// then "scheduled" (one is still marked Scheduled, past or not), "completed"
// (some done, none marked) or "none". Whether one is still to come on a day is
// issuedSchedule's (59a-issued.js).
function inspectionSummaryState(insp){
  if (!insp || !insp.known) return "unknown";
  if (insp.pending) return "scheduled";
  return insp.done ? "completed" : "none";
}

// "cancelled", "rescheduled" or "" for a route stop: the server's flag, by its
// Accela status (D-39; arrival_actuals.inspection_called_off).
function arrivalStopCalledOff(stop){
  return stop.flags.indexOf("cancelled") >= 0 ? "cancelled" : stop.flags.indexOf("rescheduled") >= 0 ? "rescheduled" : "";
}

// A route stop is finished once a result time is known or was entered (or,
// when CONFIG says so, once Accela reports a result). A cancelled or
// rescheduled one is never finished, even with a time entered for it.
function arrivalStopDone(stop){
  return !arrivalStopCalledOff(stop) &&
    !!(stop.actual || stop.entered || (CONFIG.ARRIVALS.COMPLETED_WHEN_RESULT && stop.result));
}
