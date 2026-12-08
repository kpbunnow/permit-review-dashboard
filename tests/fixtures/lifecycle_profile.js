// TEST-ONLY lifecycle profile: the foundation F6 proof (5.86). NEVER shipped
// and never part of src/: tests/js/view-profile.test.js and
// tools/browser_smoke.cjs inject it into a copy of the built page, just before
// the closing "})();", so it runs in the page's own scope like any partial.
//
// It registers, through the extension points only, a record-oriented view of
// synthetic issued permits that have NO review tasks: a source descriptor, a
// record-kind item track (inspection-shaped attempts), a selector, a view in
// its own section and a Full details section. No generic loader, filter,
// count, render or details code knows it exists. Its status words and
// categories are fixtures, not a business rule; the deferred inspection view
// is not implemented by this file.
(function(){
  var NS = "TestLifecycleRecords";
  SECTIONS.push({ id: "lct", label: "Lifecycle (test only)" });

  REPORT_SOURCES.lifecycle = {
    label: "Lifecycle (test)", url: "test-lifecycle.xml", timeoutMs: 10000,
    matches: function(root){ return !!root && root.localName === "Report" && root.getAttribute("Name") === NS; },
    // One row per inspection-shaped attempt: RecordID, Address, Issued,
    // AttemptId, AttemptAt, Result, Inspector.
    parse: function(text, what){
      var doc = readXmlDocument(text, what), root = doc.documentElement;
      if (!REPORT_SOURCES.lifecycle.matches(root)) throw new Error(what + " is not the test lifecycle report.");
      var rows = [];
      Array.prototype.forEach.call(doc.getElementsByTagName("Details"), function(d){
        rows.push({ id: d.getAttribute("RecordID") || "", address: d.getAttribute("Address") || "",
          issued: d.getAttribute("Issued") || "", attempt: d.getAttribute("AttemptId") || "",
          at: d.getAttribute("AttemptAt") || "", result: d.getAttribute("Result") || "",
          inspector: d.getAttribute("Inspector") || "" });
      });
      rows.total = rows.length;
      return rows;
    },
    merge: function(permits, rows){
      var skipped = 0;
      rows.forEach(function(r){
        if (!r.id) { skipped++; return; }
        var p = permits.get(r.id);
        if (!p) { p = makePermit(r.id); permits.set(r.id, p); }
        takeFirst(p, "address", r.address);
        p.has_lct = true;
        if (r.issued) recordFact(p, { kind: "issued", value: true, at: new Date(r.issued), source: "lifecycle" });
        if (r.attempt) attachSubject(p, { source: "lifecycle", kind: "attempt", id: subjectId([r.id, r.attempt]),
          at: r.at ? new Date(r.at) : null, actors: { assigned: r.inspector }, evidence: { result: r.result } });
      });
      return { rows: rows.length, skipped: skipped };
    },
    contract: { grain: "one row per inspection-shaped attempt (test only)", keys: ["RecordID", "AttemptId"], home: null,
      scope: "synthetic test records", complete: true, schema: 1, nullable: ["AttemptAt", "Result", "Inspector"],
      depends: [], enriches: [], bounds: { window: null, limit: null, paging: false } },
    snapshot: null, at: null, error: null, loading: false, source: "server"
  };

  REVIEW_TRACKS.lct = { kind: "record", name: "Lifecycle", otherName: "", others: [], present: "has_lct", pickup: false,
    reviewerLabel: "Inspector", emptyStatus: "Not scheduled",
    taskList: function(p){
      return subjectsOf(p, "attempt").map(function(s){
        return { id: s.id, key: s.id, label: "Inspection attempt", task: "Inspection attempt", status: s.evidence.result,
          reviewer: s.actors.assigned || "", date: s.at, active: true, activityKnown: true,
          complete: s.evidence.result === "Pass", completionKnown: true };
      });
    },
    categorize: function(t){ return t.status === "Pass" ? [CAT_REV_DONE, null] : [CAT_NEEDS_REV, SUB_UNDER]; },
    taskOpen: function(t){ return t.complete !== true; },
    ageDefault: { warn: null, alert: null } };

  RECORD_SELECTORS.lifecycle = function(records){
    return records.filter(function(p){ return recordLifecycle(p).state === "issued"; });
  };

  REVIEW_TYPES.push({ id: "lct", label: "Lifecycle (test)", track: "lct", report: "lifecycle", section: "lct",
    selector: "lifecycle", requires: ["haslct"], excludes: [], noun: "records", startLabel: "issued",
    approvedLabel: "Passed" });

  DETAIL_SECTIONS.push({ id: "lifecycle", title: "Lifecycle (test)",
    applies: function(p){ return factsOf(p, "issued").length > 0; },
    html: function(p){
      var f = factsOf(p, "issued")[0];
      return '<p class="dr-muted">Issued ' + esc(f.at ? fmtDate(f.at) : "date not reported") +
        ' (reported by the test lifecycle source); ' + subjectsOf(p, "attempt").length + ' attempt(s).</p>';
    } });
})();
