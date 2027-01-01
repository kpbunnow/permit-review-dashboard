// ============================================================================
// WORK TOOLS — navigation from My work, and personal backups
// ============================================================================
// Work navigation and portable personal tracking. Backups deliberately omit
// report snapshots, observation history, drafts and shared workflow state.
var WORK_IMPORT = null;
var WORK_IMPORT_SEQUENCE = 0;
// A workload table count that opens the matching tasks.
function workCountButton(n, kind){
  return (
    '<button type="button" data-work-count="' +
    kind +
    '" aria-label="Show ' +
    n +
    " " +
    (kind === "all" ? "records" : kind + " tasks") +
    '">' +
    n +
    "</button>"
  );
}
// Is this task one of those a workload count (d) refers to?
function workDrillTask(t, d){
  if (
    !workOpen(t) ||
    (t.rev || "Unassigned / not reported") !== d.staff ||
    (t.taskType || t.label) !== d.type
  )
    return false;
  if (d.kind === "action") return workOwner(t) === "ours";
  if (d.kind === "waiting") return workOwner(t) !== "ours";
  if (d.kind === "warning")
    return workOwner(t) === "ours" && (taskColour(t) === "red" || taskColour(t) === "yellow");
  return true;
}
// The note above a drilled-down list, with a way back out.
function workDrillLabel(){
  if (!WORK.drill) return "";
  return (
    "<p>Workload drill-down: " +
    esc(WORK.drill.staff) +
    " · " +
    esc(WORK.drill.type) +
    " · " +
    esc(WORK.drill.kind) +
    ' tasks. Only matching tasks are shown below. <button type="button" data-work-act="clear-drill">Clear Workload Drill-Down</button></p>'
  );
}
// The "table" layout: one line per record instead of a card.
function workCompactRow(g){
  var tasks = WORK.drill
    ? g.tasks.filter(function(t){
        return workDrillTask(t, WORK.drill);
      })
    : g.tasks;
  return (
    '<article class="work-record work-compact" data-work-record="' +
    esc(g.p.record_id) +
    '"><div><h3>' +
    permitNumberHtml(g.p.record_id, g.p) +
    "</h3><p>" +
    esc(g.p.address ? g.p.address.toUpperCase() : "No address reported") +
    "</p></div><div><p>" +
    esc(workNext(g.p, tasks, WORK.person)) +
    "</p><p>" +
    esc(
      tasks
        .map(function(t){
          return (
            t.label + ": " + workPersonText(t) + " — " + (t.status || "Not reported")
          );
        })
        .join("; ")
    ) +
    '</p></div><div><button type="button" data-work-act="details" aria-label="Full Details for ' + esc(g.p.record_id) + '">Full Details</button> <button type="button" data-work-act="copy-summary">Copy Coordination Summary</button></div></article>'
  );
}
// Counts only cover what is loaded; say so when any report is not current.
function workCoverage(){
  var incomplete = Object.keys(REPORT_SOURCES).some(function(id){
    return !sourceCoverage(id, (STATE.reports || {})[id], new Date(), STATE.reports || {}).current;
  });
  return incomplete
    ? "Combined workload is incomplete or may be out of date. Counts cover only loaded report copies."
    : "Counts cover the currently loaded reports, not necessarily all agency work.";
}
// Tabs (Personal / Changes / Team), the layout choice and the due count.
function renderWorkNavigation(){
  var tab = WORK.bucket === "changes" ? "Changes" : WORK.bucket === "team" ? "Team" : "Personal";
  document.querySelectorAll('#workTabs [role="tab"]').forEach(function(b){
    var on = b.id === "workTab" + tab;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
  });
  document.getElementById("workTabChanges").textContent =
    "Changes (" +
    workEventsForPerson().filter(function(e){
      return !e.seen;
    }).length +
    ")";
  document.getElementById("workPanel").setAttribute("aria-labelledby", "workTab" + tab);
  document.getElementById("workBuckets").classList.toggle("hidden", tab !== "Personal");
  document.getElementById("workLayout").value = WORK.layout;
  // Counted over ALL personal tracking, including records no loaded report
  // contains any more: a follow-up date is the user's own promise.
  var due = Object.keys(WORK.personal).filter(function(id){
    return workDate(WORK.personal[id].followup) && WORK.personal[id].followup <= workDay(new Date());
  }).length;
  document.getElementById("workDue").innerHTML =
    '<button type="button" data-work-bucket="due">' +
    due +
    " personal follow-ups due through today</button>";
  document
    .getElementById("workFreshness")
    .setAttribute("data-incomplete", String(workCoverage().indexOf("incomplete") >= 0));
}
// Plain text for pasting into an email or Teams. Private notes are never
// included; report freshness is.
function workCoordinationSummary(p){
  var tasks = workTasks(p);
  // Read top to bottom by whoever receives it: what the record is, how far
  // to trust the snapshot (report freshness, coverage), then each review
  // and any handoff. It describes what the reports show, not what to do.
  return [
    "Record: " + p.record_id,
    "Address: " + (p.address || "Not reported"),
    "Coordination summary from loaded reports; verify current workflow.",
    workCoverage(),
    landUseWindowNote()
  ]
    .concat(identityConflict(p) ? [INTEL_IDENTITY_ACTION + ": " + intelIdentityWhy() + "."] : [])
    .concat(
      Object.keys(REPORT_SOURCES).map(function(id){
        var m = (STATE.reports || {})[id];
        return (
          REPORT_SOURCES[id].label +
          ": " +
          FRESHNESS[freshnessState(m, new Date())].word +
          (m && m.at ? "; loaded " + centralTimestamp(m.at) : "")
        );
      })
    )
    .concat(
      // Closed tasks are listed too, marked, so the reader sees the whole
      // picture rather than an apparently short workflow.
      tasks.map(function(t){
        return (
          t.label +
          " | Staff / reported reviewer: " +
          workPersonText(t, "Not reported") +
          " | " +
          (t.status || "Status Not Reported") +
          " | " +
          (workOpen(t) ? "Open" : "Completed / not open")
        );
      })
    )
    .concat(
      workHandoffs(p, tasks).map(function(h){
        return "Handoff: " + h.type + " — " + h.reason + " " + h.doubt + "Next owner: " + h.owner;
      })
    )
    .concat(["Other open reviews may run in parallel; they are not necessarily blockers."])
    .join("\n");
}
// The exported personal backup (format/version checked on restore). It holds
// only what staff typed - notes, follow-ups, watch and in-progress marks -
// never report data or change history, which a new load recreates.
function workBackup(){
  return {
    format: "permit-dashboard-personal",
    version: 1,
    exportedAt: new Date().toISOString(),
    person: WORK.person,
    personal: WORK.personal
  };
}
// All-or-nothing: one bad entry rejects the whole file, with a reason.
function validateWorkBackup(value){
  if (
    !value ||
    value.format !== "permit-dashboard-personal" ||
    value.version !== 1 ||
    !value.personal ||
    typeof value.personal !== "object" ||
    Array.isArray(value.personal)
  )
    throw new Error("Choose a version 1 personal tracking backup exported by this dashboard.");
  // Each record is rebuilt from its four known fields only, so nothing else
  // in the file (extra keys, a hand-edited value) reaches storage.
  var ids = Object.keys(value.personal),
    personal = Object.create(null);
  if (ids.length > CONFIG.WORK.MAX_PERSONAL) throw new Error("Backup exceeds the personal record limit.");
  ids.forEach(function(id){
    var p = value.personal[id];
    if (
      !id ||
      id.length > 200 ||
      !p ||
      typeof p !== "object" ||
      Array.isArray(p) ||
      typeof p.watch !== "boolean" ||
      typeof p.doing !== "boolean" ||
      typeof p.note !== "string" ||
      p.note.length > CONFIG.WORK.NOTE_LENGTH ||
      typeof p.followup !== "string" ||
      (p.followup && !workDate(p.followup))
    )
      throw new Error("Backup contains invalid personal tracking. No records were restored.");
    personal[id] = { watch: p.watch, doing: p.doing, note: p.note, followup: p.followup };
  });
  return { person: typeof value.person === "string" ? value.person.slice(0, 150) : "", personal: personal };
}
// Existing tracking wins unless the user explicitly chose replacement.
function mergeWorkBackup(current, incoming, replace){
  // The limit is checked on the combined result, before anything is saved:
  // a restore either fits completely or changes nothing.
  var merged = Object.create(null);
  Object.keys(current).forEach(function(id){
    merged[id] = current[id];
  });
  Object.keys(incoming).forEach(function(id){
    if (replace || !Object.prototype.hasOwnProperty.call(merged, id)) merged[id] = incoming[id];
  });
  if (Object.keys(merged).length > CONFIG.WORK.MAX_PERSONAL)
    throw new Error("Combined tracking exceeds the personal record limit. No records were restored.");
  return merged;
}
// Tab keyboard navigation, layout, backup export and the reviewed import.
function wireWorkTools(){
  // Another window saved tracking. Say so, but do not reload by itself:
  // that could replace what the user is in the middle of typing here.
  window.addEventListener("storage", function(ev){
    if (ev.key === WORK_KEY && ev.oldValue !== ev.newValue)
      document.getElementById("workMessage").textContent =
        "Tracking changed in another window. Reload Saved Tracking to review it; your in-window draft is retained.";
  });
  document.getElementById("workReload").addEventListener("click", workReloadSaved);
  document.getElementById("workTabs").addEventListener("keydown", moveBetweenWorkTabs);
  document.getElementById("workLayout").addEventListener("change", function(){
    WORK.layout = this.value;
    workPersist();
    renderWorkCenter();
  });
  document.getElementById("workExport").addEventListener("click", exportWorkBackup);
  document.getElementById("workImport").addEventListener("change", previewWorkImport);
  document.getElementById("workImportCancel").addEventListener("click", function(){
    WORK_IMPORT_SEQUENCE++;
    WORK_IMPORT = null;
    document.getElementById("workImport").value = "";
    document.getElementById("workImportPreview").classList.add("hidden");
  });
  document.getElementById("workImportApply").addEventListener("click", applyWorkImport);
}

// Arrow keys / Home / End move between tabs (the WAI-ARIA tabs pattern).
function moveBetweenWorkTabs(ev){
  var tabs = Array.from(this.querySelectorAll('[role="tab"]')),
    i = tabs.indexOf(ev.target);
  if (i < 0 || ["ArrowLeft", "ArrowRight", "Home", "End"].indexOf(ev.key) < 0) return;
  ev.preventDefault();
  i =
    ev.key === "Home"
      ? 0
      : ev.key === "End"
        ? tabs.length - 1
        : (i + (ev.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
  tabs[i].click();
  tabs[i].focus();
}

// Export: a download made in the page (no server involved). The object URL
// is released a moment later, once the browser has started the download.
function exportWorkBackup(){
  var blob = new Blob([JSON.stringify(workBackup(), null, 2)], { type: "application/json" }),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "permit-personal-" + workDay(new Date()) + ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function(){
    URL.revokeObjectURL(url);
  }, 1000);
  document.getElementById("workMessage").textContent =
    "Backup downloaded. It contains saved personal notes; store it in an approved location. Unsaved drafts and report history are excluded.";
}

// Restoring is two steps: read and validate the file, show a summary of
// what would change (workImportPreview), and only apply on "Restore". The
// sequence number drops a slow read that a newer choice has replaced.
function previewWorkImport(){
  var input = this,
    file = input.files[0],
    sequence = ++WORK_IMPORT_SEQUENCE;
  WORK_IMPORT = null;
  document.getElementById("workImportPreview").classList.add("hidden");
  if (!file) return;
  if (file.size > CONFIG.WORK.BACKUP_BYTES) {
    document.getElementById("workMessage").textContent = "Backup is too large. No tracking changed.";
    input.value = "";
    return;
  }
  file
    .text()
    .then(function(text){
      if (sequence !== WORK_IMPORT_SEQUENCE) return;
      var parsed;
      try {
        parsed = JSON.parse(text);
      } catch (ignored) {
        throw new Error("Invalid backup JSON. No personal tracking changed.");
      }
      WORK_IMPORT = validateWorkBackup(parsed);
      var ids = Object.keys(WORK_IMPORT.personal),
        conflicts = ids.filter(function(id){
          return Object.prototype.hasOwnProperty.call(WORK.personal, id);
        }).length;
      document.getElementById("workImportSummary").textContent =
        "Review restore: " +
        ids.length +
        " records, including " +
        conflicts +
        " conflicts. Existing tracking is kept unless you select replacement. Report data, history, and acknowledgments will not change.";
      document.getElementById("workImportReplace").checked = false;
      document.getElementById("workImportPreview").classList.remove("hidden");
    })
    .catch(function(err){
      if (sequence !== WORK_IMPORT_SEQUENCE) return;
      WORK_IMPORT = null;
      document.getElementById("workMessage").textContent = "Invalid backup: " + err.message;
    })
    .finally(function(){
      if (sequence === WORK_IMPORT_SEQUENCE) input.value = "";
    });
}

// Apply a reviewed restore. The new tracking is saved through the same
// merge as any edit; if the save fails, the in-window tracking is put back
// exactly as it was. The controls are disabled while the save is pending
// so a second click cannot start a competing restore.
function applyWorkImport(){
  if (!WORK_IMPORT) return;
  try {
    workCaptureDrafts();
    var old = WORK.personal,
      person = WORK.person,
      merged = mergeWorkBackup(
        old,
        WORK_IMPORT.personal,
        document.getElementById("workImportReplace").checked
      );
    WORK.personal = merged;
    // The backup's name is only used when this window has none chosen.
    if (!WORK.person) WORK.person = WORK_IMPORT.person;
    document.getElementById("workMessage").textContent = "Restoring personal backup…";
    document.getElementById("workImportApply").disabled = true;
    document.getElementById("workImport").disabled = true;
    document.getElementById("workImportCancel").disabled = true;
    return workPersist()
      .then(function(ok){
        if (!ok) {
          WORK.personal = old;
          WORK.person = person;
          document.getElementById("workMessage").textContent =
            "Restore could not be saved. Existing tracking retained. " + WORK.storageError;
          return;
        }
        WORK_IMPORT = null;
        document.getElementById("workImportPreview").classList.add("hidden");
        // Preserve in-memory drafts, but don't let old form fields recapture saved
        // values as new drafts after restoring an explicitly reviewed backup.
        document.getElementById("workBody").innerHTML = "";
        renderWorkCenter();
        document.getElementById("workMessage").textContent =
          "Personal backup restored. Any unsaved drafts remain in this window.";
      })
      .catch(function(){
        document.getElementById("workMessage").textContent =
          "Restore could not finish. Review saved tracking before trying again.";
      })
      .finally(function(){
        document.getElementById("workImportApply").disabled = false;
        document.getElementById("workImport").disabled = false;
        document.getElementById("workImportCancel").disabled = false;
      });
  } catch (err) {
    document.getElementById("workMessage").textContent = err.message;
  }
}
