// TEST-ONLY SQL foundation profile: the roadmap Q4/Q6 proof (6.01). NEVER
// shipped and never part of src/. tests/js/scoped-sources.test.js and
// tools/browser_smoke.cjs inject it into a copy of the built page, just before
// the closing "})();", like the F6 lifecycle profile.
//
// It reads the synthetic database views that tests/synthetic_sql_views.py
// registers on the server (served for real by tools/sql_foundation_demo.py):
//   sqlsyn_issued  a records source: synthetic issued permits with NO review
//                  tasks, for one explicit scope (issued since 2026-11-01).
//                  Two views share it with independent membership: every
//                  issued record, and Building-kind records only.
//   sqlsyn_events  a scoped detail source: one permit's inspection-shaped
//                  events, loaded lazily in Full details and paged. It is
//                  never merged into the list.
// Its words and categories are fixtures, not business rules. The deferred
// issued-permit, inspection and expiration views are NOT implemented here.
(function(){
  var NS = "DashboardSyntheticFoundation";
  var SCOPE = "since=2026-11-01";
  SECTIONS.push({ id: "sqf", label: "SQL foundation (test only)" });

  REPORT_SOURCES.sqlissued = {
    label: "Issued (test)", url: "/db/sqlsyn_issued.xml?" + SCOPE, timeoutMs: 10000, maxBytes: 256 * 1024,
    matches: function(root){ return !!root && root.localName === "Report" && root.getAttribute("Name") === "SyntheticIssued"; },
    parse: function(text, what){
      var doc = readXmlDocument(text, what), root = doc.documentElement;
      if (!REPORT_SOURCES.sqlissued.matches(root) || root.namespaceURI !== NS) throw new Error(what + " is not the synthetic issued answer.");
      // A list answer must be the scope this source asks for; a downloaded
      // copy of another scope (or of none) is not this list.
      if (root.getAttribute("DashboardScope") !== SCOPE) throw new Error(what + " answers a different request, so it was not used.");
      var rows = [];
      Array.prototype.forEach.call(doc.getElementsByTagNameNS(NS, "Details"), function(d){
        rows.push({ id: d.getAttribute("RecordID") || "", issued: d.getAttribute("IssuedDate") || "", kind: d.getAttribute("Kind") || "" });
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
        p.has_sqi = true;
        p.sqi_kind = r.kind || null;           // unknown stays unknown
        recordFact(p, { kind: "issued", value: true, at: r.issued ? new Date(r.issued + "T00:00:00") : null, source: "sqlissued" });
      });
      return { rows: rows.length, skipped: skipped };
    },
    contract: { grain: "one row per synthetic issued permit", keys: ["RecordID"], home: null,
      scope: "synthetic permits issued on or after the requested date", complete: true, schema: 1,
      nullable: ["Kind"], depends: [], enriches: [], bounds: { window: "issued since 2026-11-01", limit: 500, paging: false } },
    snapshot: null, at: null, error: null, loading: false, source: "server"
  };

  // A record track: the issued fact, never an invented review task.
  REVIEW_TRACKS.sqi = { kind: "record", name: "Issued", otherName: "", others: [], present: "has_sqi", pickup: false,
    reviewerLabel: "Recorded by", emptyStatus: "Issue date not reported",
    taskList: function(p){
      return factsOf(p, "issued").map(function(f, i){
        return { id: "issued-" + i, key: "issued-" + i, label: "Issued", task: "Issued", status: "Issued",
          reviewer: "", date: f.at, active: false, activityKnown: true, complete: true, completionKnown: true };
      });
    },
    categorize: function(){ return [CAT_REV_DONE, null]; },
    taskOpen: function(){ return false; },
    ageDefault: { warn: null, alert: null } };

  RECORD_SELECTORS.sqlissued = function(records){
    return records.filter(function(p){ return !!p.has_sqi && recordLifecycle(p).state === "issued"; });
  };
  RECORD_SELECTORS.sqlissued_bld = function(records){
    return records.filter(function(p){ return !!p.has_sqi && p.sqi_kind === "BLD"; });
  };

  REVIEW_TYPES.push({ id: "sqi", label: "Issued (test)", track: "sqi", report: "sqlissued", section: "sqf",
    selector: "sqlissued", requires: ["hassqi"], excludes: [], noun: "records", startLabel: "issued", approvedLabel: "Issued" });
  REVIEW_TYPES.push({ id: "sqib", label: "Issued Building (test)", track: "sqi", report: "sqlissued", section: "sqf",
    selector: "sqlissued_bld", requires: ["hassqi"], excludes: [], noun: "records", startLabel: "issued", approvedLabel: "Issued" });

  SCOPED_SOURCES.sqlsyn_events = { id: "sqlsyn_events", label: "Events (test)", url: "/db/sqlsyn_events.xml",
    namespace: NS, name: "SyntheticEvents", schema: 1, timeoutMs: 10000, maxBytes: 256 * 1024, maxRows: 500, maxValueChars: 400, required: ["RecordID", "Seq", "EventType"], scopeColumns: {record: "RecordID"}, cursor: "after", pageLimit: "limit",
    params: [
      { name: "limit", type: "int", min: 1, max: 50, default: 3 },
      { name: "record", type: "record", required: true, max_len: 30 },
      { name: "after", type: "cursor" }
    ] };

  // Typed subjects from the detail rows, on a holder that is NOT the record:
  // repeated rows collapse, arrival order does not matter, and nothing here
  // changes the list, its counts or its membership.
  function eventSubjects(p, rows){
    var holder = {};
    rows.forEach(function(r){
      var id = subjectId([r.RecordID, r.Seq]);
      if (!id || r.RecordID !== p.record_id) return;
      attachSubject(holder, { source: "sqlsyn_events", kind: "event", id: id,
        at: r.EventDate ? new Date(r.EventDate) : null,
        actors: {}, evidence: { type: r.EventType || "", result: r.Result || "" } });
    });
    return subjectsOf(holder, "event");
  }

  DETAIL_SECTIONS.push({ id: "sqlevents", title: "Events (test)", source: "sqlsyn_events",
    applies: function(p){ return !!p.has_sqi; },
    params: function(p){ return { record: p.record_id }; },
    html: function(p, view){
      var events = eventSubjects(p, view.rows);
      if (!events.length) return '<p class="dr-muted">No events reported for this permit (this does not mean none are required).</p>';
      return '<ul class="sqf-events">' + events.map(function(s){
        return '<li data-event="' + esc(s.id) + '">' + esc(s.evidence.type) + ' · ' +
          esc(s.evidence.result || "result not reported") + ' · ' + esc(s.at ? fmtDate(s.at) : "date not reported") + '</li>';
      }).join("") + '</ul>';
    } });
})();
