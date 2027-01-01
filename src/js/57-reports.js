// ============================================================================
// REPORT SOURCES — loading, provenance, coverage and status of every source
// ============================================================================
// Timing (roadmap D2): durations, sizes and counts only - never report
// contents, record numbers or names - so support details can show where a
// slow load spends its time. PERF.filters keeps the last 50 filter passes.
var PERF = { sources: {}, renderMs: null, filters: [] };
function perfNow(){ return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(); }
function perfSource(id, facts){ PERF.sources[id] = facts; }
function perfFilter(ms){ PERF.filters.push(ms); if (PERF.filters.length > 50) PERF.filters.shift(); }
// The steps of one redraw (renderAll), each in ms: staff names, shared facts,
// filter controls, rows, the filter pass and restoring what was open. Merge
// is timed in combineReports (PERF.mergeMs), parsing per source.
var PERF_PHASES = ["names", "facts", "controls", "rows", "filter", "restore"];
function perfPhases(){
  var out = {}, last = perfNow();
  PERF.phases = out;
  return function(name){ var now = perfNow(); out[name] = now - last; last = now; };
}
function perfP95(list){
  if (!list.length) return null;
  var sorted = list.slice().sort(function(a, b){ return a - b; });
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
}
// The support-details lines, one per measured source plus render and filter.
function perfSummaryLines(){
  var ms = function(v){ return v === null || v === undefined ? "n/a" : Math.round(v) + " ms"; };
  var lines = Object.keys(PERF.sources).map(function(id){
    var s = PERF.sources[id];
    return "Timing " + ((REPORT_SOURCES[id] || {}).label || id) + ": server " + ms(s.serverMs) + ", waited " + ms(s.waitMs) +
      ", parse " + ms(s.parseMs) + ", " + Math.round(s.bytes / 1024) + " KB, " + s.rows + " rows" + (s.unchanged ? ", unchanged (reused in memory)" : "");
  });
  lines.push("Timing page: last render " + ms(PERF.renderMs) + ", filter p95 " + ms(perfP95(PERF.filters)) +
    " over " + PERF.filters.length + " passes, last merge " + ms(PERF.mergeMs));
  if (PERF.phases) lines.push("Timing render steps: " + PERF_PHASES.map(function(name){
    return name + " " + ms(PERF.phases[name]);
  }).join(", "));
  return lines;
}

// Independent report providers. Snapshots are committed only for the current
// load generation. Combining providers always starts from clean main records,
// so supplemental fields can never mutate a cached main snapshot.
var REPORT_SOURCES = {
  main: { label: "Active Workflow", url: CONFIG.PROXY_URL, timeoutMs: CONFIG.ACTIVE_REPORT_TIMEOUT_MS, parse: parseReportXml, merge: mergeMainSnapshot,
    matches: function(root){ return root && root.localName === "Report" &&
      (root.namespaceURI === SSRS_NS || root.getAttribute("Name") === SSRS_NS || (!root.namespaceURI && !root.getAttribute("Name"))); },
    // F3 contract: what a row is, its key, which section lists its records
    // without a review task (recordHome), and what the answer covers.
    contract: {grain: "one row per permit with an active workflow", keys: ["RECORD_ID"], home: "bcr",
      scope: "active Plan/Zoning workflow, all permit types the report selects", complete: true,
      schema: 1, nullable: ["ADDR_LINE", "DESCRIPTION", "Intake_STATUS_DATE", "BALANCE_DUE", "ACTIVE_WORKFLOW", "PlanReview_*", "ZoningReview_*", "Prof_*", "ASI_*"],
      depends: [], enriches: [], bounds: {window: null, limit: null, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  historic: { label: "Historic", url: CONFIG.HISTORIC_PROXY_URL, timeoutMs: CONFIG.HISTORIC_REPORT_TIMEOUT_MS, parse: parseHistoricXml, merge: mergeHistoricRows,
    matches: function(root){ return root && (CONFIG.HISTORIC.NAMESPACES.indexOf(root.namespaceURI) >= 0 ||
      CONFIG.HISTORIC.REPORT_NAMES.indexOf(root.getAttribute("Name")) >= 0); },
    contract: {grain: "one row per permit with an active Historic or Landmark review", keys: ["RECORD_ID"], home: "bcr",
      scope: "active Local Historic and Landmark reviews", complete: true,
      schema: 1, nullable: ["district", "designation", "task flags", "assigned fields"],
      depends: [], enriches: ["main"], bounds: {window: null, limit: null, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  landuse: { label: "Site Plan", url: CONFIG.LAND_USE_PROXY_URL, timeoutMs: CONFIG.LAND_USE_REPORT_TIMEOUT_MS, parse: parseLandUseXml, merge: mergeLandUseRows,
    matches: landUseRootMatches,
    contract: {grain: "one row per active Site Plan task or reported child of an active LM verification", keys: ["RecordId", "TID4", "TID5"], home: "lu",
      scope: "LNDUSE/LNDMAP/LNDMAC/LNDSPR tasks on records opened in the last year (SQL only)", complete: true,
      schema: 1, nullable: ["TID4", "TID5", "AssignedTo", "TaskStatus", "ParentTask", "contacts"],
      depends: [], enriches: [], bounds: {window: "records opened in the last year through today (SQL only)", limit: null, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  // Worked out by the server from live Accela data (56a-site-approvals.js;
  // TRIAL-96-G): which building plans are approved where each Site Plan record
  // is. A companion: the list never waits for it.
  siteApprovals: { label: "Building Plans At Site Plan Locations", url: CONFIG.SITE_APPROVALS_PROXY_URL, timeoutMs: CONFIG.SITE_APPROVALS_TIMEOUT_MS,
    parse: parseSiteApprovalsXml, merge: mergeSiteApprovalRows, matches: siteApprovalsRootMatches,
    records: false, companionOf: "landuse", saidInSection: true, usedBy: "the building plans approved at a Site Plan location",
    contract: {grain: "one row per building plan permit shown beside a Site Plan record, or one row for a record that has none", keys: CONFIG.LAND_USE.APPROVALS_KEY, home: null,
      scope: "BLDNRC and BLDNCC permits with an approved Building Code review at the address or parcel of a listed Site Plan record, opened within a year of it; the same place is not proof of the same project, and a permit entered under another address and parcel is not found", complete: true,
      schema: 1, nullable: ["Reason", "PermitID", "PermitStatus", "PermitOpened", "ApprovedOn", "Conditions", "Place", "Work"],
      depends: [], enriches: ["landuse"], bounds: {window: "permits opened within a year of the Site Plan record", limit: null, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  // Database only (59-issuance.js): the Online Permits tab's Ready To Issue
  // and No-review queues' own report. Before
  // the task list, so that list can attach to the permits it adds.
  issuance: { label: "Issuance", url: CONFIG.ISSUANCE_PROXY_URL, timeoutMs: CONFIG.ISSUANCE_REPORT_TIMEOUT_MS,
    parse: parseIssuanceXml, merge: mergeIssuanceRows, matches: issuanceRootMatches,
    contract: {grain: "one row per active Permit Issuance task", keys: ["RecordID", "ProcessId", "StepId"], home: "bcr",
      scope: "Permitting/Building and Permitting/Zoning permits with an explicitly active, unfinished Permit Issuance task (Issuance on a Zoning record); includes reviewed and no-review workflows; says nothing about other record types or stages", complete: true,
      schema: 8, nullable: ["RecordStatus", "ZoningStatus", "ZoningStatusDate", "ZoningActionBy", "ZoningComments", "IntakeDate", "FiledDate", "ApplicantName", "ApplicantBusiness", "ApplicantPhone", "ApplicantEmail",
        "ProfType", "ProfName", "ProfBusiness", "ProfPhone", "ProfEmail", "FeeNew", "Holds", "OtherOpenCount", "BuildingCount", "BuildingNotIssued", "ProfCount", "Balance", "NoReview", "NoReviewReason", "AccelaID1", "AccelaID2", "AccelaID3"],
      depends: [], enriches: ["main"], bounds: {window: null, limit: null, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  // Database only (59a-issued.js; roadmap S1, 6.10 trial): issued permits
  // that are not closed. Records, not reviews: home null, so they are listed
  // only by the Issued permits view's own selector.
  issued: { label: "Issued Permits", url: CONFIG.ISSUED_PROXY_URL, timeoutMs: CONFIG.ISSUED_REPORT_TIMEOUT_MS,
    parse: parseIssuedXml, merge: mergeIssuedRows, matches: issuedRootMatches,
    contract: {grain: "one row per issued permit", keys: ["RecordID"], home: null,
      scope: "Permitting/Building and Permitting/Zoning permits issued in the last 7306 days (Permit Issuance task completed as Issued) and not closed, withdrawn or revoked, excluding void; says nothing about older, closed or unissued permits", complete: true,
      schema: 3, nullable: ["Status", "StatusDate", "RecordSubType", "RecordCategory", "Address", "Description", "Balance", "AccelaID1", "AccelaID2", "AccelaID3", "AssignedStaff"],
      depends: [], enriches: [], bounds: {window: "permits issued in the last 7306 days", limit: 120000, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  // Database only (59e-intake.js; 6.50 trial): BLD records left at an open
  // Intake task, with their contacts on the row. Records, not reviews: home
  // null, so only the intake queues' own selectors list them.
  intake: { label: "Online Intake", url: CONFIG.INTAKE_PROXY_URL, timeoutMs: CONFIG.INTAKE_REPORT_TIMEOUT_MS,
    parse: parseIntakeXml, merge: mergeIntakeRows, matches: intakeRootMatches,
    contract: {grain: "one row per BLD record with an open Intake task", keys: ["RecordID"], home: null,
      scope: "records numbered BLD with an active, unfinished Intake workflow task, whatever the record status; says nothing about other record types or records past Intake", complete: true,
      schema: 2, nullable: ["RecordStatus", "RecordStatusDate", "RecordGroup", "RecordSubType", "RecordCategory", "Address", "Description", "Balance", "IntakeStatus", "IntakeStatusDate", "IntakeComment", "OtherOpenCount", "BuildingCount", "BuildingPermits", "AccelaID1", "AccelaID2", "AccelaID3",
        "ApplicantName", "ApplicantBusiness", "ApplicantPhone", "ApplicantEmail", "ProfType", "ProfName", "ProfBusiness", "ProfPhone", "ProfEmail", "AppContactName", "AppContactPhone", "AppContactEmail"],
      depends: [], enriches: [], bounds: {window: null, limit: 20000, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  // Database only (59i-certificates.js; 7.26 trial): issued BLDNRC / BLDNCC
  // permits whose Certificate of Occupancy task is not completed. Records,
  // not reviews: home null, so only the tab's own selector lists them.
  certificates: { label: "Certificate Of Occupancy", url: CONFIG.CERTIFICATES_PROXY_URL, timeoutMs: CONFIG.CERTIFICATES_REPORT_TIMEOUT_MS,
    parse: parseCertificatesXml, merge: mergeCertificateRows, matches: certificatesRootMatches,
    contract: {grain: "one row per issued BLDNRC or BLDNCC permit with its Certificate of Occupancy task not completed", keys: ["RecordID"], home: null,
      scope: "issued BLDNRC and BLDNCC permits whose Certificate of Occupancy task is not completed (or was reopened: active again after completion) and that have an invoiced certificate fee (COO1 or ZNCOO) or an open Certificate of Occupancy task; says nothing about other record types or permits whose certificate task is completed", complete: true,
      schema: 5, nullable: ["IssuedDate", "Status", "RecordType", "RecordSubType", "RecordCategory", "Address", "Description", "AccelaID1", "AccelaID2", "AccelaID3",
        "FeePaid", "CoTaskStatus", "CoTaskStatusDate", "CoTaskBy", "CoTaskComment", "CoTaskActive", "CoTaskReopened", "CoTaskStart", "CoTaskStartFrom", "FireTask", "FireApproved",
        "FireStatus", "FireDate", "FireInspector", "FinalResult", "FinalDate", "FinalInspector", "Links"],
      depends: [], enriches: [], bounds: {window: null, limit: 20000, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  // Database only (59j-certificate-contacts.js; 7.41): the contacts on the permits
  // the Certificate of Occupancy tab lists, its companion. Before 7.41 the
  // tab had none: the Issued permits contacts reach only permits that list
  // names, and many certificate permits are older or closed. It sits before
  // issuedContacts because that merge remembers its last answer and assumes
  // no later source adds contacts.
  certificateContacts: { label: "Certificate Of Occupancy Contacts", url: CONFIG.CERTIFICATE_CONTACTS_PROXY_URL, timeoutMs: CONFIG.CERTIFICATES_REPORT_TIMEOUT_MS,
    parse: parseCertificateContactsXml, merge: mergeCertificateContactRows, matches: certificateContactsRootMatches,
    records: false, companionOf: "certificates", usedBy: "the Contact button in the Certificate of Occupancy tab",
    contract: {grain: "one row per contact on a permit the Certificate of Occupancy tab lists", keys: ["RecordID", "Kind", "ContactType", "Name", "Business", "Phone", "Email"], home: null,
      scope: "licensed professionals, active record contacts and the application contact on the permits the Certificate of Occupancy list names; says nothing about other permits", complete: true,
      schema: 1, nullable: ["ContactType", "Name", "Business", "Phone", "Email"],
      depends: [], enriches: ["certificates"], bounds: {window: null, limit: 100000, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  // Database only (59b-issued-contacts.js; 6.33): the contacts on those
  // permits. Its companion: asked for whenever the Issued permits view asks
  // for its own report (reportsInSection), and only fills in permits that
  // report listed, so it alone never paints the page.
  issuedContacts: { label: "Issued Permit Contacts", url: CONFIG.ISSUED_CONTACTS_PROXY_URL, timeoutMs: CONFIG.ISSUED_REPORT_TIMEOUT_MS,
    parse: parseIssuedContactsXml, merge: mergeIssuedContactRows, matches: issuedContactsRootMatches,
    records: false, companionOf: "issued", usedBy: "the Contact button in the Issued permits view",
    contract: {grain: "one row per contact on an issued permit", keys: ["RecordID", "Kind", "ContactType", "Name", "Business", "Phone", "Email"], home: null,
      scope: "licensed professionals, active record contacts and the application contact on the permits the issued-permit summary lists; says nothing about other permits", complete: true,
      schema: 1, nullable: ["ContactType", "Name", "Business", "Phone", "Email"],
      depends: [], enriches: ["issued"], bounds: {window: "permits issued in the last 7306 days", limit: 300000, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  // Database only (59d-issued-inspections.js; 6.39): each listed permit's
  // inspection summary, a companion like the contacts. The list never waits
  // for it; the four Issued permits queues list nothing until it arrives.
  issuedInspections: { label: "Issued Permit Inspections", url: CONFIG.ISSUED_INSPECTIONS_PROXY_URL, timeoutMs: CONFIG.ISSUED_REPORT_TIMEOUT_MS,
    parse: parseIssuedInspectionsXml, merge: mergeIssuedInspectionRows, matches: issuedInspectionsRootMatches,
    records: false, companionOf: "issued", usedBy: "the Needs Inspection, Needs Next Inspection, Failed Inspection Needs Follow-Up, About To Expire, Need Renewal Or Final Inspection and Expired Close Permit queues",
    contract: {grain: "one row per issued permit", keys: ["RecordID"], home: null,
      scope: "the inspection counts, latest completed inspection and next scheduled date of each permit the issued-permit summary lists; says nothing about other permits", complete: true,
      schema: 1, nullable: ["InspectionsUndated", "NextInspectionDate", "UpcomingInspectionDate", "LatestScheduledDate", "LastInspectionDate", "LastInspectionType", "LastInspectionResult", "LastInspectionId"],
      depends: [], enriches: ["issued"], bounds: {window: "permits issued in the last 7306 days", limit: 120000, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" },
  // Database only (58-tasks.js). Last, so the permits it attaches to exist.
  // It tells the fixed-review views who has each task. Until 6.25 it was also
  // the Other reviews view's own report and added the permits that view
  // listed; that view was removed in 6.26 (its 244,000-task load cost more
  // than it gave). Since 6.87 it can add a zoning letter on its own.
  tasks: { label: "Assignments", url: CONFIG.TASKS_PROXY_URL, timeoutMs: CONFIG.TASKS_REPORT_TIMEOUT_MS, parse: parseTasksXml, merge: mergeTaskRows,
    matches: tasksRootMatches, section: "bcr", records: false,
    addsRecord: function(row){ return taskAddsRecord(row.RecordID, row); },
    usedBy: "current assignment in the Building Code, Zoning, Sign/Letter and Historic views, and the Zoning Letters (ZONZL) no report lists",
    contract: {grain: "one row per active workflow task", keys: ["RecordID", "ProcessId", "StepId"], home: "bcr",
      scope: "active Plan, Zoning, Landmark and Local Historic Review tasks not explicitly complete (6.26); missing completion remains unverified; cannot show that a review was never required", complete: true,
      schema: 2, nullable: ["AssignedTo", "AssignedDate", "AssignedDept", "ActionBy", "Active", "Complete"],
      depends: [], enriches: ["main", "historic", "issuance"], bounds: {window: null, limit: null, paging: false}},
    snapshot: null, at: null, error: null, loading: false, source: "server" }
};

// ---- The page's side of each source definition (refactoring plan R5, 7.12)
// The server gathers everything it says about a source into one definition
// (serve_dashboard.source_definition), written out in docs/SOURCE_MANIFEST.json.
// These say what the page expects of the same source, and sourceAgreement
// lists every way the two differ; tests/js/source-manifest.test.js runs it
// for every source, so a format, key, deadline, size or load-policy change on
// one side only fails a test instead of a staff member's refresh.

// When the page asks for a source: with its section, when a view that needs
// it opens, or once per record (Full details).
function sourceLoadPolicy(id){
  if (typeof SCOPED_SOURCES !== "undefined" && SCOPED_SOURCES[id]) return "per record";
  var d = REPORT_SOURCES[id];
  if (!d) return null;
  if (d.section) return "with section";
  if (d.companionOf) return sourceLoadPolicy(d.companionOf);
  return REVIEW_TYPES.some(function(t){
    return (t.report || "main") === id && !t.loadOnOpen && (REVIEW_TRACKS[t.track] || {}).kind !== "record";
  }) ? "with section" : "on demand";
}

function pageSourceExpectations(){
  var out = Object.keys(REPORT_SOURCES).map(function(id){
    var d = REPORT_SOURCES[id];
    return {id: id, url: d.url, timeoutMs: d.timeoutMs, maxBytes: d.maxBytes || 0, schema: d.contract.schema,
            keys: d.contract.keys, matches: d.matches, load: sourceLoadPolicy(id)};
  });
  out.push({id: "history", url: CONFIG.HISTORY_PROXY_URL, timeoutMs: CONFIG.HISTORY_REPORT_TIMEOUT_MS,
            maxBytes: CONFIG.HISTORY.MAX_BYTES, schema: CONFIG.HISTORY.SCHEMA, keys: null, load: "on demand",
            matches: function(root){ return reportRootMatches(root, CONFIG.HISTORY.NAMESPACE); }});
  Object.keys(SCOPED_SOURCES).forEach(function(id){
    var d = SCOPED_SOURCES[id];
    out.push({id: id, url: d.url, timeoutMs: d.timeoutMs, maxBytes: d.maxBytes, schema: d.schema, keys: null,
              load: "per record", matches: function(root){ return reportRootMatches(root, d.namespace); }});
  });
  return out;
}

function sourceKeyName(k){ return String(k).replace(/_/g, "").toLowerCase(); }
function sourceTestRoot(namespace, name){
  return {localName: "Report", namespaceURI: namespace || null,
          getAttribute: function(a){ return a === "Name" ? (name || null) : null; }};
}

// Every way one page expectation (above) differs from the server's
// definition of the same source (a SOURCE_MANIFEST.json entry), as sentences.
function sourceAgreement(page, server){
  var problems = [], what = page.id + " (" + page.url + ")";
  if (page.schema !== server.schema)
    problems.push(what + " reads answer format " + page.schema + " but the server sends " + server.schema);
  if (!(page.timeoutMs > server.answer_budget_s * 1000))
    problems.push(what + " stops waiting after " + (page.timeoutMs / 1000) + " s, but the server may take " + server.answer_budget_s + " s");
  if (page.maxBytes && server.payload && page.maxBytes < server.payload.max_bytes)
    problems.push(what + " refuses answers over " + page.maxBytes + " bytes that the server sends (up to " + server.payload.max_bytes + ")");
  if (page.load !== server.load)
    problems.push(what + " is asked for " + page.load + " but the server registers it " + server.load);
  var queries = server.queries || [{query: server.query, namespace: server.namespace, name: server.name, key: server.key}];
  queries.forEach(function(q){
    if (page.matches && !page.matches(sourceTestRoot(q.namespace, q.name)))
      problems.push(what + " does not accept the answer of " + q.query);
    if (page.keys && q.key && q.key.map(sourceKeyName).join("|") !== page.keys.map(sourceKeyName).join("|"))
      problems.push(what + " keys rows by " + page.keys.join(", ") + " but " + q.query + " by " + q.key.join(", "));
  });
  if (page.matches && page.matches(sourceTestRoot("SomeOtherSource", "SomeOtherSource")))
    problems.push(what + " accepts another source's answer");
  return problems;
}

// Resolve required dependencies per root. A bad descriptor blocks only its
// own root, so unrelated sections still load. Optional enrichments are not
// requests. IDs come from release-controlled descriptors, never from URLs.
function sourceLoadPlan(roots){
  var ids = [], errors = Object.create(null);
  (roots || []).forEach(function(root){
    var visiting = [], done = new Set(), local = [];
    function visit(id){
      if (!Object.prototype.hasOwnProperty.call(REPORT_SOURCES, id)) throw new Error("A required report is not registered. Close and reopen the dashboard or ask for an update.");
      if (visiting.indexOf(id) >= 0) throw new Error("Required reports contain a dependency cycle. Ask the dashboard maintainer to correct the report definitions.");
      if (done.has(id)) return;
      visiting.push(id);
      ((REPORT_SOURCES[id].contract || {}).depends || []).forEach(visit);
      visiting.pop(); done.add(id); local.push(id);
    }
    try { visit(root); local.forEach(function(id){ if (ids.indexOf(id) < 0) ids.push(id); }); }
    catch (err) { err.stage = "dependency"; err.unsupported = true; errors[root] = err; }
  });
  return {ids: ids, errors: errors};
}

// The reports a section's views read, so its badges and warnings stay its own:
// a Site Plan outage is not Building Code Review's concern, and vice versa.
// A view marked loadOnOpen (6.10: Issued permits) asks for its report only
// while it is the open view (rt, default the current one): it adds no live
// query, and no status badge, to every refresh of its section. Once asked
// for, a report stays current on refresh (sourcesNeeded keeps it).
function reportsInSection(section, rt){
  var ids = [], current = rt || reviewType();
  var selected = reviewTypeDef(current);
  // A record source supplies its own population and facts. Opening it first
  // must not query unrelated review/assignment datasets. Previously requested
  // sources still retain their own refresh lifecycle in sourcesNeeded.
  // Its companions (6.33: the issued permits' contacts) come with it.
  // Include evidence for all counts on the same screen.
  function withAlso(list, t){
    queueFamilySources(t).forEach(function(id){
      [id].concat(reportCompanions(id)).forEach(function(x){ if (list.indexOf(x) < 0) list.push(x); });
    });
    return list;
  }
  if (sectionOf(current) === section && (REVIEW_TRACKS[selected.track] || {}).kind === "record") {
    return withAlso([selected.report || "main"].concat(reportCompanions(selected.report || "main")), selected);
  }
  viewsInSection(section).forEach(function(t){
    if (t.loadOnOpen && t.id !== current) return;
    [t.report || "main"].concat(reportCompanions(t.report || "main")).forEach(function(id){
      if (ids.indexOf(id) < 0) ids.push(id);
    });
    if (t.id === current) withAlso(ids, t);
  });
  // Sources that serve a whole section rather than one view (the task list).
  Object.keys(REPORT_SOURCES).forEach(function(id){
    if (REPORT_SOURCES[id].section === section && ids.indexOf(id) < 0) ids.push(id);
  });
  return ids;
}

// Sources that only enrich one report's records and load with it
// (companionOf), in REPORT_SOURCES order.
function reportCompanions(id){
  return Object.keys(REPORT_SOURCES).filter(function(c){ return REPORT_SOURCES[c].companionOf === id; });
}

function mergeMainSnapshot(permits, snapshot){
  snapshot.permits.forEach(function(p, id){
    // Fields the report parse filled are the active workflow report's; each
    // combine gets its own provenance and conflict list (snapshots stay as parsed).
    var provenance = Object.create(null);
    ["address", "description", "accela_id1", "accela_id2", "accela_id3"].forEach(function(f){ if (p[f]) provenance[f] = "main"; });
    permits.set(id, Object.assign({}, p, {contacts: Object.assign({}, p.contacts), designers: Object.assign({}, p.designers),
      sources: {}, provenance: provenance, identity_evidence: copyEvidence(p.identity_evidence ||
        (IDENTITY_FIELDS.some(function(f){ return !!p[f]; }) ? [{source: "main", parts: IDENTITY_FIELDS.map(function(f){ return p[f] || ""; })}] : [])),
      identity_conflicts: copyEvidence(p.identity_conflicts || [])}));
    // Every later report may add a role or a fuller name to one of these.
    ownContactEntries(permits.get(id));
  });
  return {rows: snapshot.total, skipped: snapshot.skipped};
}

function parseReportFile(text, filename){
  var root = readXmlDocument(text, "That file").documentElement;
  var id = Object.keys(REPORT_SOURCES).filter(function(key){ return REPORT_SOURCES[key].matches(root); })[0];
  if (!id) throw new Error("That file is not a recognized dashboard report. Download the XML report and try again.");
  return {report: id, filename: filename, snapshot: REPORT_SOURCES[id].parse(text, "That file")};
}

// An answer over its load limit. `what` names the source ("The issued-permit
// summary"); without one it is the review history, which keeps its own
// advice (6.64: every source used to say "Review history exceeds...").
function reportLimitError(what){
  if (what && !/^(The|That) /.test(what)) what = "The " + what + " data";   // a source label ("Issued permits")
  var err = new Error(what && what !== "The review history"
    ? what + " exceeds the dashboard's safe load limit; this answer was not used. An earlier copy remains available if loaded. Ask the maintainer to review this source's load limit."
    : "Review history exceeds the dashboard's safe load limit; this answer was not used. An earlier copy remains available if loaded. Check Accela or ask the maintainer to review the history scope.");
  err.budget = true; return err;
}
// All sizes are UTF-8 bytes, not UTF-16 character counts.
function reportUtf8Bytes(text){ return new TextEncoder().encode(text).length; }
function readReportBody(response, limit, what){
  if (response.status === 204) return Promise.resolve({text: "", bytes: 0});
  if (!limit) return response.text().then(function(text){ return {text: text, bytes: reportUtf8Bytes(text)}; });
  var length = Number(response.headers.get("Content-Length"));
  if (length > limit) {
    if (response.body && response.body.cancel) response.body.cancel().catch(function(){});
    return Promise.reject(reportLimitError(what));
  }
  if (!response.body || !response.body.getReader) {
    if (length === 0 && response.headers.get("Content-Length") === "0") return Promise.resolve({text: "", bytes: 0});
    return Promise.reject(new Error("This browser cannot load bounded review history. Update Microsoft Edge or Chrome and reopen the dashboard."));
  }
  var reader = response.body.getReader(), decoder = new TextDecoder("utf-8"), parts = [], bytes = 0;
  var buffer = new Uint8Array(65536), used = 0;
  // A single pump promise avoids retaining one pending promise per tiny
  // network fragment until EOF. Only the bounded decoded parts survive.
  return new Promise(function(resolve, reject){
    function read(){
      reader.read().then(function(chunk){
        try {
          if (chunk.done) {
            parts.push(decoder.decode(buffer.subarray(0, used), {stream: true})); parts.push(decoder.decode());
            resolve({text: parts.join(""), bytes: bytes}); return;
          }
          bytes += chunk.value.byteLength;
          if (bytes > limit) { reader.cancel().catch(function(){}); throw reportLimitError(what); }
          var offset = 0;
          while (offset < chunk.value.byteLength) {
            var count = Math.min(buffer.length - used, chunk.value.byteLength - offset);
            buffer.set(chunk.value.subarray(offset, offset + count), used); used += count; offset += count;
            if (used === buffer.length) { parts.push(decoder.decode(buffer, {stream: true})); used = 0; }
          }
          read();
        } catch (err) { reject(err); }
      }, reject);
    }
    read();
  });
}

// Resolves {text, fetchedAt, freshness}: the server says when it fetched the
// data and how fresh its source is (X-Dashboard-Fetched-At / -Freshness,
// serve_dashboard.REPORT_PROVENANCE; roadmap A4). An older server sends
// neither: fetchedAt is then null (the receive time is used) and the
// freshness unknown.
// 6.46: a connection the server closed with no answer (the browser's bare
// "Failed to fetch") is tried once more after a short pause; a second one
// says what to do rather than repeating the browser's words.
var REPORT_RETRY_MS = 3000;
function fetchReportText(provider){
  return fetchReportTextOnce(provider).catch(function(err){
    if (!err.network) throw err;
    return new Promise(function(resolve){ setTimeout(resolve, REPORT_RETRY_MS); })
      .then(function(){ return fetchReportTextOnce(provider); })
      .catch(function(again){
        if (!again.network) throw again;
        var e = new Error("the dashboard server closed the connection without an answer, twice. " +
          "Retry; if it happens again, close every dashboard window, open the dashboard again, " +
          "and send support the newest file in its logs folder");
        e.stage = "fetch"; e.network = true;
        throw e;
      });
  });
}

function fetchReportTextOnce(provider){
  var controller = new AbortController();
  var timer = setTimeout(function(){ controller.abort(); }, provider.timeoutMs || CONFIG.REPORT_TIMEOUT_MS || 160000);
  var tokenAtStart = provider.fetchToken;
  var previous = provider.source === "server" && provider.snapshot && provider.snapshotToken;
  return fetch(provider.url, {credentials: "include", cache: "no-store", signal: controller.signal,
    headers: provider.merge ? {"X-Dashboard-Snapshot": previous || "new"} : {}})
    .then(function(response){
      // Only an answer already arriving can extend a pending list paint.
      // A later request or file load invalidates this marker by identity.
      if (response.ok && tokenAtStart && provider.fetchToken === tokenAtStart)
        provider.readingToken = tokenAtStart;
      return readReportBody(response, provider.maxBytes || 0, provider.label).then(function(body){
      var text = body.text;
      if (!response.ok) {
        // 7.16: the dashboard server answers 413 only when a source is past
        // its load limit (its payload budget), whether or not the page sets a
        // byte limit of its own. Before, a source without one showed only
        // "HTTP 413" and "Retry", and retrying cannot help.
        if (response.status === 413) throw reportLimitError(provider.label);
        throw new Error("HTTP " + response.status + "\n\n" + text);
      }
      var token = response.headers.get("X-Dashboard-Snapshot");
      if (!/^[a-f0-9]{64}$/.test(token || "")) token = "";
      var unchanged = response.status === 204;
      if (unchanged && (!previous || previous !== token || provider.snapshotToken !== token)) {
        throw new Error("The report has no matching copy. Refresh Data to try again.");
      }
      var stamp = response.headers.get("X-Dashboard-Fetched-At");
      var at = stamp ? new Date(stamp) : null;
      var serverMs = parseInt(response.headers.get("X-Dashboard-Fetch-Ms") || "", 10);
      // Foundation F3: the answer's format version, and the source's own
      // load watermark when a release ever sends one (none does yet: a fetch
      // time is not a watermark). Both unknown from an older server.
      var schema = parseInt(response.headers.get("X-Dashboard-Schema") || "", 10);
      var asOfText = response.headers.get("X-Dashboard-Source-As-Of");
      var asOf = asOfText ? new Date(asOfText) : null;
      return {text: text, token: token, unchanged: unchanged, bytes: body.bytes, fetchedAt: at && !isNaN(at.getTime()) ? at : null,
              freshness: response.headers.get("X-Dashboard-Freshness") || "",
              serverMs: isNaN(serverMs) ? null : serverMs,
              readStarted: parseInt(response.headers.get("X-Dashboard-Read-Started") || "", 10) || null,
              schema: isNaN(schema) ? null : schema,
              sourceAsOf: asOf && !isNaN(asOf.getTime()) ? asOf : null};
    }); }).catch(function(err){
      if (err.name === "AbortError") { err = new Error(provider.label + " request timed out. Retry or load a downloaded XML report."); err.timedOut = true; }
      // fetch() and a body read reject with a TypeError when the connection
      // fails; everything else here is an Error with an HTTP status.
      else if (err.name === "TypeError" && !err.stage) err.network = true;
      if (!err.stage) err.stage = "fetch";
      throw err;
    }).finally(function(){
      if (provider.readingToken === tokenAtStart) provider.readingToken = null;
      clearTimeout(timer);
    });
}

// Foundation F3: an answer in a NEWER format than this page understands is
// refused before parsing (it would be misread), with what to do. An older
// server that sends no version is accepted as before.
function schemaProblem(provider, schema){
  var known = (provider.contract || {}).schema;
  if (!schema || !known || schema <= known) return;
  var err = new Error(provider.label + " report is in a newer format (version " + schema + ") than this dashboard understands (version " +
    known + "). Close and reopen the dashboard to load the current version, or ask for the update.");
  err.unsupported = true; err.stage = "schema";
  throw err;
}

function reportMeta(provider){
  return {ok: !!provider.snapshot && !provider.error, loading: provider.loading, requested: !!provider.requested,
    stale: !!provider.snapshot && !!provider.error, at: provider.at, source: provider.source,
    filename: provider.filename || "", message: provider.error ? provider.error.message : "",
    via: provider.source === "file" ? "" : (provider.via || ""),
    freshness: provider.source === "file" ? "" : (provider.freshness || ""),
    schema: provider.source === "file" ? null : (provider.schema || null),
    sourceAsOf: provider.source === "file" ? null : (provider.sourceAsOf || null),
    unsupported: !!(provider.error && provider.error.unsupported)};
}

function combineReports(){
  var mergeStarted = perfNow();
  var data = {permits: new Map(), total: 0, skipped: 0, reports: {}};
  _contactAnswers = null;                 // chosen again from what is loaded now (59b)
  noteContactCoverage();
  noteDrawnContacts();
  var aliases = new Map();
  Object.keys(REPORT_SOURCES).forEach(function(id){
    var provider = REPORT_SOURCES[id];
    var meta = data.reports[id] = reportMeta(provider);
    if (provider.snapshot !== null) {
      // Membership (F1/F5): the records this source's rows named, joined by
      // number alias; fields it offers are attributed to it (provenance).
      var touched = {}, merged;
      _mergingSource = id;
      try { merged = provider.merge(membershipView(data.permits, touched, aliases), provider.snapshot); }
      finally { _mergingSource = null; }
      Object.keys(touched).forEach(function(rid){ var p = data.permits.get(rid); if (p) markSource(p, id); });
      // Totals count the rows of the lists; the task list's own row count is
      // on its line in the support details.
      if (!provider.section && provider.records !== false) { data.total += merged.rows; data.skipped += merged.skipped; }
      meta.rows = merged.rows; meta.skipped = merged.skipped;
      if (merged.missingPermits) meta.missingPermits = merged.missingPermits;
      if (merged.uncheckedSites) meta.uncheckedSites = merged.uncheckedSites;
      if (merged.unnamedRecords) meta.unnamedRecords = merged.unnamedRecords;
    }
  });
  finishIntake();
  finishIssuance();
  PERF.mergeMs = perfNow() - mergeStarted;
  data.historic = data.reports.historic;
  return data;
}

var _paintedSnapshots = null;
var _paintedContacts = null;
var _paintedOnlineReplaced = "";
function updateReportMetadata(){
  Object.keys(REPORT_SOURCES).forEach(function(id){
    var previous = _lastGoodData.reports[id] || {}, meta = reportMeta(REPORT_SOURCES[id]);
    // During a held Refresh a provider can have its new answer while the
    // visible rows still belong to the previous snapshot. Keep their own
    // provenance and mark them refreshing until the new snapshot is painted.
    if (_holdPaintSeq && _paintedSnapshots && _paintedSnapshots[id] !== REPORT_SOURCES[id].snapshot) {
      meta = Object.assign({}, previous, {loading: true, requested: true});
    }
    meta.rows = previous.rows || 0; meta.skipped = previous.skipped || 0;
    if (previous.missingPermits) meta.missingPermits = previous.missingPermits;
    if (previous.uncheckedSites) meta.uncheckedSites = previous.uncheckedSites;
    if (previous.unnamedRecords) meta.unnamedRecords = previous.unnamedRecords;
    _lastGoodData.reports[id] = meta;
  });
  _lastGoodData.historic = _lastGoodData.reports.historic;
  STATE.reports = _lastGoodData.reports;
  STATE.historic = _lastGoodData.historic;
  // A metadata-only change (a refresh that started or failed, roadmap R1)
  // can end the issuance evidence: then everything is drawn again.
  if (!rerenderIfEvidenceChanged()) { updateDataHealth(_lastGoodData); apply({metaOnly: true}); }
  updateSupportSummary();
}
function paintAvailableReports(){
  // Roadmap R2 (5.78): any source that contributes records is shown on its
  // own; each failed view keeps its own banner with Retry and file recovery
  // (renderReportStatus). A supplementary list can also stand alone
  // when it adds a record, such as an open zoning letter.
  // On the FIRST paint, loaded sources that produced no permit at all are
  // not data to show, unless the open view's own report is among them
  // (an empty queue there is a real answer): the failure, with file
  // recovery, is shown instead.
  var ids = Object.keys(REPORT_SOURCES);
  var have = ids.some(function(id){
    var source = REPORT_SOURCES[id];
    if (source.snapshot === null) return false;
    return source.records !== false || (source.addsRecord && source.snapshot.some(source.addsRecord));
  });
  var data = null;
  if (have && !_lastGoodData) {
    var saved = readSavedFilters();
    var openingView = _activeFilterView || (saved && saved.rt) || reviewType();
    var own = REPORT_SOURCES[(reviewTypeDef(openingView) || {}).report || "main"];
    data = combineReports();
    if (!data.permits.size && !(own && own.snapshot !== null)) have = false;
  }
  if (have) {
    var changed = !_paintedSnapshots || ids.some(function(id){ return _paintedSnapshots[id] !== REPORT_SOURCES[id].snapshot; });
    // Both views can confirm their own unchanged bodies (HTTP 204) yet
    // disagree on recipients. Repaint if the winning order or coverage
    // changed anyone shown (not when both name the same people, which
    // drew 50,000 permits again for nothing).
    if (!changed && _paintedContacts && _paintedContacts.length > 1) {
      var answers = contactAnswers();
      if (_paintedContacts.some(function(old, i){
        var now = answers[i];
        // An answer that covers a permit as of an earlier read (said) can change
        // places with the other one without changing the order of the two.
        return !now || old.id !== now.id || ["listed", "together", "before", "said"].concat(answers.some(function(x){ return x.said; }) ? ["readAt", "readSeq"] : [])
          .some(function(k){ return old[k] !== now[k]; });
      })) {
        changed = sharedContactsDiffer(_lastGoodData.permits, _paintedContacts, answers);
        // What is drawn is now also what these answers say, so the next
        // answer is compared with them.
        if (!changed) _paintedContacts = answers;
      }
    }
    // D-71: the same for the people of issuance and intake, whose turn an "unchanged" can end or bring back.
    if (!changed && _lastGoodData && onlineReplacedNow() !== _paintedOnlineReplaced) {
      data = combineReports();
      changed = onlinePeopleDiffer(_paintedOnlineReplaced, onlineReplacedNow(), _lastGoodData.permits, data.permits);
      if (!changed) { _paintedOnlineReplaced = onlineReplacedNow(); data = null; }
    }
    if (changed || !_lastGoodData) {
      presentLoadedData(data || combineReports());
      _paintedSnapshots = {};
      _paintedContacts = _contactAnswers;  // only populated for overlapping permits
      _paintedOnlineReplaced = onlineReplacedNow();
      ids.forEach(function(id){ _paintedSnapshots[id] = REPORT_SOURCES[id].snapshot; });
    } else {
      // Nobody differs, but who is newest may: the screen now stands for these reads.
      if (_paintedSnapshots) noteDrawnContacts();
      updateReportMetadata();
      // A confirmed identical body can have a newer fetch time. Keep
      // provenance, recovery and the header in step without rebuilding rows.
      if (ids.some(function(id){ return REPORT_SOURCES[id].confirmed; })) {
        refreshLoadedTime(_lastGoodData);
        finishSuccessfulLoad(_lastGoodData);
      }
    }
    ids.forEach(function(id){ REPORT_SOURCES[id].confirmed = false; });
    // Main recovery remains available without putting every working view
    // under a global warning for an unavailable supplemental report.
    if (REPORT_SOURCES.main.error) showStatusError(REPORT_SOURCES.main.error);
  } else if (!ids.some(function(id){ return REPORT_SOURCES[id].loading; })) {
    var failed = ids.filter(function(id){ return REPORT_SOURCES[id].error; })[0];
    throw (failed && REPORT_SOURCES[failed].error) || new Error("No report data is available.");
  } else if (REPORT_SOURCES.main.error) {
    // Offer file recovery immediately even if another report is still slow.
    showStatusError(REPORT_SOURCES.main.error);
  }
}

// Roadmap B2: which reports this page needs now. Only the open section's
// reports (a Site Plan user never waits on, or loads the city database for,
// Building Code's), every report while My work is open (its team and change
// counts combine all sections), and anything already shown, so a refresh
// keeps every copy on screen current.
function sourcesNeeded(){
  var ids = Object.keys(REPORT_SOURCES);
  if (typeof WORK !== "undefined" && WORK && WORK.open) {
    // My work follows review tasks. A report only views marked loadOnOpen
    // read (6.46: the Issued permits list, its contacts and inspection
    // summary, about 37,000 permits) holds none, so opening My work does not
    // fetch it; once a view has asked for it, it stays current as before.
    var openNow = reportsInSection(sectionOf(reviewType()), reviewType());
    var forWork = ids.filter(function(id){ return !onlyLoadedOnOpen(id) || openNow.indexOf(id) >= 0; });
    // Read under the open Action Center too, or its lists would never load.
    if (actionsOpen()) forWork = forWork.concat(actionSources().filter(function(id){ return forWork.indexOf(id) < 0; }));
    var all = sourceLoadPlan(forWork); return all.ids.concat(Object.keys(all.errors));
  }
  // Before the first render the page still shows its default view; the
  // view it will open on is the saved one.
  var saved = _lastGoodData ? null : readSavedFilters();
  var view = saved ? saved.rt : reviewType(), section = sectionOf(view);
  var wanted = reportsInSection(section, view);
  // A report asked for before stays current on refresh, except one only
  // loadOnOpen views read (6.46: the Issued permits list and its companions,
  // three long queries): it is refreshed when its view is open, and marked
  // to reload when that view is next opened (loadReports, ensureSources).
  var roots = ids.filter(function(id){
    return wanted.indexOf(id) >= 0 || (REPORT_SOURCES[id].requested && !onlyLoadedOnOpen(id));
  });
  // The Action Center reads several lists at once, and keeps them current.
  if (actionsOpen()) actionSources().forEach(function(id){ if (roots.indexOf(id) < 0) roots.push(id); });
  var plan = sourceLoadPlan(roots);
  return plan.ids.concat(Object.keys(plan.errors));
}

// True when every view that reads this report (or the report it is a
// companion of) loads it only while open (loadOnOpen).
function onlyLoadedOnOpen(id){
  var root = REPORT_SOURCES[id].companionOf || id;
  var users = REVIEW_TYPES.filter(function(t){ return (t.report || "main") === root; });
  return users.length > 0 && users.every(function(t){ return t.loadOnOpen; });
}

// Fetch the needed reports that were never asked for (a section switch,
// opening My work). One that is already loading is shared, not fetched again.
function ensureSources(){
  if (!_loadSeq) return;               // the first load has not started yet
  var ids = sourcesNeeded().filter(function(id){
    var p = REPORT_SOURCES[id];
    return (!p.requested || p.reloadOnOpen) && !p.loading;
  });
  loadMoreReports(ids);
}

// Load reports beside the ones on screen (a section switch, My work, Search
// all views); a failure is said as on any other load.
function loadMoreReports(ids){
  if (!ids.length) return;
  loadReports(_loadSeq, ids).catch(function(err){
    console.error("Permit dashboard load failed:", err);
    showStatusError(err);
  });
}

// Near-simultaneous answers share one render. Rebuilding the entire joined
// model once per answer was especially costly for issued contacts/summary.
// Each batch keeps the number of its load. A report that a later Refresh did
// not ask for again (one only loadOnOpen views read) can still answer for the
// earlier load. It is stored then, being the newest copy of that report, so it
// is drawn too: until TRIAL-77 it was not, and a permit's former address
// stayed on screen and in Create Email. Only while that Refresh holds its one
// redraw (loadData) is nothing drawn here: that redraw shows it.
var _reportPaintBatches = new Map();
function scheduleReportPaint(seq, group){
  if (_reportPaintBatches.has(seq)) return _reportPaintBatches.get(seq);
  var pending = new Promise(function(resolve, reject){
    var turns = CONFIG.SOURCE_PAINT_EXTRA_TURNS;
    function paint(){
      // Large lists can still be transferring when the first body parses.
      // Yield a few short turns for siblings in that case only. Never hold
      // the list for a companion still waiting on SQL or a stuck transfer.
      if (group && turns > 0 && group.some(function(id){
        var p = REPORT_SOURCES[id];
        return p.loading && p.fetchSeq === seq && p.fetchToken && p.fetchToken === p.readingToken;
      })) {
        turns--;
        setTimeout(paint, CONFIG.SOURCE_PAINT_BATCH_MS);
        return;
      }
      _reportPaintBatches.delete(seq);
      try { if (!_holdPaintSeq || _holdPaintSeq === seq) paintAvailableReports(); resolve(); }
      catch (err) { reject(err); }
    }
    setTimeout(paint, CONFIG.SOURCE_PAINT_BATCH_MS);
  });
  _reportPaintBatches.set(seq, pending);
  return pending;
}

// When the read of an answer's data STARTED, for telling which of two answers
// is newer (D-48). Not when it ended or arrived: a slow read can end after a
// later one. Not when it was asked for: the server hands a copy it read up to
// 20 seconds before, or a read already running, to a later request, and until
// TRIAL-77 a former address could win that way. The server says it, on a clock
// that never steps back within one server run. An older server says only when a read ended, in whole
// seconds, and how long it took: that gives the start or a little before. With
// neither, the answer is never the newer one, like a downloaded file.
function answerReadAt(started, fetchedAt, tookMs){
  if (started) return started;
  return fetchedAt && tookMs !== null ? fetchedAt.getTime() - tookMs : 0;
}

// One report's fetch for load `seq` (`ids`: the reports of the same load,
// for holding the paint until the last answers). Shares a fetch already in
// flight for the same load; a newer load or a file makes its answer stale.
// asked: when these reports were asked for, one time for all of them.
function reportJob(id, seq, ids, asked){
  var provider = REPORT_SOURCES[id];
  if (provider.inFlight && provider.inFlightSeq === seq && provider.loading) return provider.inFlight;
  var token = {}; provider.fetchToken = token;
  var current = function(){ return provider.fetchSeq === seq && provider.fetchToken === token; };
  var got = null, started = perfNow(), parsing = 0;
  provider.inFlightSeq = seq;
  provider.started = started;
  // The list a companion speaks for if its own load's does not arrive (59b).
  if (provider.companionOf) provider.askedList = REPORT_SOURCES[provider.companionOf].snapshot;
  var pending = fetchReportText(provider).then(function(answer){
      if (!current()) return null;
      got = answer; parsing = perfNow();
      schemaProblem(provider, answer.schema);
      if (answer.unchanged) return provider.snapshot;
      return provider.parse(answer.text, provider.label + " report");
    })
    .then(function(snapshot){
      if (!current()) return;
      provider.confirmed = got.unchanged;
      provider.snapshotToken = got.token;
      perfSource(id, {unchanged: got.unchanged, serverMs: got.serverMs, waitMs: parsing - started, parseMs: perfNow() - parsing,
        bytes: got.bytes, rows: snapshot.total !== undefined ? snapshot.total : (snapshot.length || 0)});
      provider.snapshot = snapshot; provider.at = got.fetchedAt || new Date(); provider.error = null;
      provider.source = "server"; provider.filename = ""; provider.via = snapshot.via || "";
      provider.freshness = got.freshness;
      provider.readAt = answerReadAt(got.readStarted, got.fetchedAt, got.serverMs); provider.readSeq = seq; provider.askedAt = asked;
      // Answered sooner than the read took: it had begun before it was asked for.
      provider.fromCopy = got.serverMs !== null && parsing - started < got.serverMs;
      noteContactCoverage();
      provider.schema = got.schema; provider.sourceAsOf = got.sourceAsOf;
    }, function(err){
      if (!current()) return;
      err.report = id; provider.error = err; provider.failedAt = asked;
      // 6.94: the problem report's trail says which report failed, and how.
      noteProblemAction(provider.label + " could not be loaded (" + problemErrorCode(err) + ")");
    })
    .then(function(){
      if (!current()) return;
      provider.loading = false;
      syncSourceRefresh();
      // PERF1 A (loadData): during a held Refresh only the last answer redraws.
      if (_holdPaintSeq === seq && ids.some(function(other){
        var o = REPORT_SOURCES[other]; return o.loading && o.fetchSeq === seq;
      })) { updateReportMetadata(); return; }
      // Review views keep their immediate delivery; batch only the large
      // record-view joins whose repeated rebuilds dominate loading time.
      if (viewFamily(reviewType()) !== "review") {
        var parent = provider.companionOf || id;
        return scheduleReportPaint(seq, [parent].concat(reportCompanions(parent)));
      }
      // An answer of another load while a Refresh is held (TRIAL-80: Issued
      // permits' slow contacts, back in Building Code) waits for its redraw too.
      if (_holdPaintSeq && _holdPaintSeq !== seq) { updateReportMetadata(); return; }
      paintAvailableReports();
    });
  provider.inFlight = pending;
  return pending.then(function(value){
    if (provider.inFlight === pending) provider.inFlight = null;
    return value;
  }, function(err){
    if (provider.inFlight === pending) provider.inFlight = null;
    throw err;
  });
}

function loadReports(seq, only){
  var roots = only || sourcesNeeded(), plan = sourceLoadPlan(roots);
  // A full refresh that leaves out a report already loaded (onlyLoadedOnOpen)
  // has it reload when its view is next opened.
  if (!only) Object.keys(REPORT_SOURCES).forEach(function(id){
    var p = REPORT_SOURCES[id];
    if (p.requested && plan.ids.indexOf(id) < 0) p.reloadOnOpen = true;
  });
  plan.ids.forEach(function(id){ REPORT_SOURCES[id].reloadOnOpen = false; });
  Object.keys(plan.errors).forEach(function(id){
    var p = REPORT_SOURCES[id];
    if (!p) return;
    p.error = plan.errors[id]; p.requested = true; p.loading = false; p.fetchSeq = seq;
  });
  var ids = plan.ids.filter(function(id){
    var p = REPORT_SOURCES[id];
    // A lazy child need not fetch a dependency already loaded. Explicit
    // refresh roots are refreshed, and failed dependencies retry with them.
    return !only || roots.indexOf(id) >= 0 || !p.requested || p.loading || !!p.error;
  });
  ids.forEach(function(id){
    var p = REPORT_SOURCES[id];
    if (!(p.loading && p.fetchSeq === seq && p.inFlight)) {
      p.inFlight = null; p.inFlightSeq = null;
      p.loading = true; p.requested = true; p.fetchSeq = seq;
    }
  });
  if (_lastGoodData) updateReportMetadata();
  var asked = perfNow(), jobs = ids.map(function(id){ return reportJob(id, seq, ids, asked); });
  syncSourceRefresh();
  if (Object.keys(plan.errors).length) {
    // Normal error UI remains scoped to its report, including an empty root.
    try { paintAvailableReports(); } catch (err) { jobs.push(Promise.reject(err)); }
  }
  return Promise.all(jobs);
}
function commitFileReports(results, seq){
  if (seq !== _fileSeq) return;
  var seen = {};
  results.forEach(function(result){
    if (seen[result.report]) throw new Error("Choose one file per report, then try again.");
    seen[result.report] = true;
  });
  results.forEach(function(result){
    var provider = REPORT_SOURCES[result.report];
    provider.fetchSeq = null; provider.fetchToken = null;          // a pending fetch of THIS report no longer applies
    provider.loading = false; provider.requested = true;
    provider.snapshot = result.snapshot; provider.at = new Date(); provider.error = null;
    provider.confirmed = false; provider.snapshotToken = ""; delete PERF.sources[result.report];
    provider.source = "file"; provider.filename = result.filename; provider.freshness = "";
    provider.readAt = 0; provider.readSeq = provider.askedAt = null; provider.fromCopy = false;          // how old a file's contents are is not known
  });
  noteContactCoverage();
  // Each provider records its own file name (Support details reads it).
  paintAvailableReports();
}

// ---------------------------------------------------------------------------
// Report freshness: one state per report, shown as a badge for every report
// and, for the report the selected view reads, as a banner when something is
// wrong. Each report is judged on its own, so a Historic outage never puts the
// Building Code view under a warning (and a main-report outage is never
// hidden behind a working Historic report, which the old single "Last
// successful load" line did).
//   loading     - first load still running, no copy yet
//   refreshing  - a refresh is running; the earlier copy is still shown
//   current     - loaded from the server within REPORT_OLD_AFTER_MINUTES. Says
//                 "Updated", not "Current": a successful refresh says nothing
//                 about how fresh the data underneath is (roadmap A4), so the
//                 badge adds the source's own freshness (FRESHNESS_CLASS).
//   old         - loaded from the report server, but longer ago than that
//                 (a window left open overnight)
//   file        - from a downloaded XML file, which never updates itself
//   stale       - the last refresh failed; the earlier copy is still shown
//   unavailable - failed and no copy to show
var FRESHNESS = {
  idle:        {icon: "\u2013", word: "Not loaded yet", banner: false},
  loading:     {icon: "\u21bb", word: "Loading\u2026", banner: true},
  refreshing:  {icon: "\u21bb", word: "Refreshing\u2026", banner: false},
  current:     {icon: "\u2713", word: "Updated", banner: false},
  old:         {icon: "\u25f7", word: "Not refreshed recently", banner: true},
  file:        {icon: "\u21e9", word: "Downloaded file", banner: true},
  stale:       {icon: "\u26a0", word: "Refresh failed", banner: true},
  unavailable: {icon: "\u2715", word: "Unavailable", banner: true}
};

function freshnessState(meta, now){
  // Not asked for yet (another section's report; roadmap B2): not a failure.
  if (meta && meta.requested === false && !meta.loading && !meta.at) return "idle";
  if (!meta || (meta.loading && !meta.at)) return "loading";
  if (meta.loading) return "refreshing";
  if (!meta.ok) return meta.stale ? "stale" : "unavailable";
  if (meta.source === "file") return "file";
  var limit = (CONFIG.REPORT_OLD_AFTER_MINUTES || 240) * 60000;
  if (meta.at && now && now.getTime() - meta.at.getTime() >= limit) return "old";
  return "current";
}

// One source's own coverage state, before its dependencies are looked at.
function coverageOwnState(meta, now, c){
  var state = freshnessState(meta, now);
  if (state === "idle") return "not requested";
  if (state === "refreshing") state = "loading";
  if (meta && meta.unsupported) return "unsupported";
  if ((state === "current" || state === "file") && meta && meta.missingPermits) return "partial";
  if ((state === "current" || state === "file") && meta && meta.rows === 0) return "empty";
  if (state === "current" && (c.complete === false || (meta && meta.partial))) return "partial";
  return state;
}

// Is this source's own copy complete and current (a copy still showing while
// a refresh runs counts by its last success)?
function coverageOwnCurrent(meta, now, c){
  if (!meta || meta.unsupported || meta.partial || meta.missingPermits || c.complete === false) return false;
  var copy = meta.loading && meta.ok && meta.at ? Object.assign({}, meta, {loading: false}) : meta;
  return freshnessState(copy, now) === "current" && meta.at instanceof Date && !isNaN(meta.at.getTime());
}

// What a source's answer can be relied on for (F3): one of "not requested",
// "loading", "unavailable", "stale" (failed refresh, earlier copy kept),
// "unsupported", "empty", "partial" (the source says its answer is bounded),
// "dependency unavailable", "file", "old" or "current", with the source's
// declared scope. Separate from the freshness class (live / daily copy /
// unknown) and from fetch time.
function sourceCoverage(id, meta, now, reports, trail){
  var d = REPORT_SOURCES[id] || {}, c = d.contract || {};
  var state = coverageOwnState(meta, now, c);
  reports = reports || STATE.reports || {}; trail = trail || [];
  var ownState = state, invalid = !Object.prototype.hasOwnProperty.call(REPORT_SOURCES, id) || trail.indexOf(id) >= 0;
  var dependencies = invalid ? [] : (c.depends || []).map(function(dep){
    var value = sourceCoverage(dep, reports[dep], now, reports, trail.concat(id));
    return {id: dep, state: value.state, current: value.current};
  });
  var blocked = dependencies.some(function(dep){ return !dep.current; });
  if (invalid || dependencies.some(function(dep){ return dep.state === "unsupported"; })) state = "unsupported";
  else if (blocked) state = "dependency unavailable";
  return coverageFacts({state: state, ownState: ownState, blocked: blocked || invalid,
    current: !invalid && !blocked && coverageOwnCurrent(meta, now, c), dependencies: dependencies}, c, meta || {});
}

// What a coverage answer also says about the source: its contract's scope,
// grain, bounds and links, and the answer's freshness, schema and as-of.
function coverageFacts(out, c, m){
  out.scope = c.scope || ""; out.grain = c.grain || ""; out.freshness = m.freshness || "unknown";
  out.schema = m.schema || null; out.sourceAsOf = m.sourceAsOf || null;
  out.bounds = c.bounds || null; out.depends = (c.depends || []).slice(); out.enriches = (c.enriches || []).slice();
  return out;
}

// What the server says about the data underneath (REPORT_PROVENANCE in
// serve_dashboard.py): [badge words, tooltip sentence]. Anything else,
// including an older server that sends nothing, is unknown.
var FRESHNESS_CLASS = {
  "live":       ["live data", "The data was read live from Accela at that time."],
  "daily copy": ["daily copy", "The data comes from a daily copy of Accela; the time of that copy is not reported."],
  "unknown":    ["source age unknown", "How old the data underneath is has not been verified; changes made in Accela today may not appear yet."]
};
function freshnessClass(c){ return FRESHNESS_CLASS[c] || FRESHNESS_CLASS.unknown; }

// "8:41 AM" today, "Nov 21, 8:41 AM" on another day - in Central time, as
// the header's "Loaded ... CT" is, so the two never disagree on a PC set to
// another zone.
function freshTime(at, now){
  if (!at) return "";
  var tz = {timeZone: "America/Chicago"};
  var sameDay = now && at.toLocaleDateString("en-US", tz) === now.toLocaleDateString("en-US", tz);
  return sameDay ? at.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit", timeZone: "America/Chicago"})
    : at.toLocaleString("en-US", {month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago"});
}

function freshAgo(at, now){
  var minutes = Math.max(0, Math.round((now.getTime() - at.getTime()) / 60000));
  if (minutes < 120) return minutes + " minutes ago";
  var hours = Math.round(minutes / 60);
  return hours < 48 ? hours + " hours ago" : Math.round(hours / 24) + " days ago";
}

// Which views read a report ("Building Code, Zoning and Sign"), from REVIEW_TYPES.
function reportViewNames(id){
  var names = REVIEW_TYPES.filter(function(t){ return (t.report || "main") === id; })
    .map(function(t){ return t.label; });
  return names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names.join("");
}

// Pure: everything the badge and banner say about one report. Text only;
// callers escape it.
function reportFreshness(id, meta, now){
  var provider = REPORT_SOURCES[id] || {label: id};
  var coverage = sourceCoverage(id, meta, now);
  var state = freshnessState(meta, now), def = FRESHNESS[state];
  if (coverage.blocked) {
    var required = coverage.dependencies.filter(function(d){ return !d.current; }).map(function(d){
      return ((REPORT_SOURCES[d.id] || {}).label || "Required report") + " (" + d.state + ")";
    });
    return {state: "unavailable", icon: "!", word: "Required report unavailable", short: "Required report unavailable",
      detail: "Required report coverage is incomplete: " + required.join(", "),
      banner: "The " + provider.label + " copy has incomplete required-report coverage" + (required.length ? ": " + required.join(", ") : ". Report definitions need an update") +
        ". Retry or ask the dashboard maintainer for help. Loaded rows remain available for reference.", error: true, hasCopy: !!(meta && meta.at)};
  }
  var at = meta && meta.at;
  var c = { id: id, label: provider.label, name: provider.label + " report", word: def.word, state: state,
    at: at, now: now, time: freshTime(at, now), via: (meta && meta.via) || "",
    cls: freshnessClass(meta && meta.freshness),
    reason: meta && meta.message ? errorSummary(meta.message) : "",
    file: meta && meta.filename ? " (" + meta.filename + ")" : "" };
  var banner = FRESHNESS_BANNER[state] ? FRESHNESS_BANNER[state](c) : "";
  return {state: state, icon: def.icon, word: def.word,
    short: FRESHNESS_SHORT[state] ? FRESHNESS_SHORT[state](c) : def.word, detail: freshnessDetail(c),
    banner: def.banner ? banner : "", error: state === "stale" || state === "unavailable", hasCopy: !!at};
}

// The badge text per state (states not listed show just the word).
var FRESHNESS_SHORT = {
  current:    function(c){ return c.word + " " + c.time + " · " + c.cls[0] + (c.via === "database" ? " · database" : ""); },
  refreshing: function(c){ return c.word + " showing the " + c.time + " copy"; },
  old:        function(c){ return "Loaded " + freshAgo(c.at, c.now); },
  file:       function(c){ return c.word + " · " + c.time; },
  stale:      function(c){ return c.word + " · showing " + c.time; }
};

// The banner above the list per state; each says what to do next.
var FRESHNESS_BANNER = {
  loading: function(c){ return "The " + c.name + " is still loading. Its permits appear here when it arrives."; },
  old: function(c){
    return "The " + c.name + " was last loaded " + freshAgo(c.at, c.now) + " (" + c.time +
      "). Refresh Data to see current statuses.";
  },
  file: function(c){
    return "Showing a downloaded copy of the " + c.name + c.file + ", loaded " + c.time +
      ". It does not update by itself; use Refresh Data when the report server is reachable.";
  },
  stale: function(c){
    return "The " + c.name + " could not be refreshed" + (c.reason ? " (" + c.reason + ")" : "") +
      ". Showing the copy loaded " + c.time + "; statuses may be out of date. Retry, or load a downloaded copy of the report.";
  },
  unavailable: function(c){
    return "The " + c.name + " could not be loaded" + (c.reason ? " (" + c.reason + ")" : "") +
      ". Retry, or load a downloaded copy of the report.";
  }
};

// The badge's tooltip / accessible name: state, time, source and the views
// that use the report.
function freshnessDetail(c){
  var usedBy = (REPORT_SOURCES[c.id] || {}).usedBy;
  var views = reportViewNames(c.id);
  return c.label + ": " + c.word + (c.time ? ", loaded " + c.time : "") + (c.state === "file" ? c.file : "") +
    (c.via === "database" && c.state !== "file" ? ", read straight from the database" : "") +
    (c.reason && (c.state === "stale" || c.state === "unavailable") ? ". " + c.reason : "") +
    (c.state === "file" ? ". A downloaded copy does not say when the report was run" : ". " + c.cls[1].replace(/\.$/, "")) +
    (usedBy ? ". Used for " + usedBy + "."
            : ". Used by the " + views + " view" + (views.indexOf(" and ") >= 0 ? "s" : "") + ".");
}

// Draw the badges (every report) and the banner (the selected view's report).
// Called from apply() and a once-a-minute timer, so both only touch the DOM
// when their text changes: rewriting the banner under a focused Retry button
// would drop keyboard focus.
var _freshHtml = {badges: null, banner: null};
// The records a view gets from a source beside its own report (`adds`).
var ADDED_RECORDS = {tasks: "zoning letters", issuance: "sign permits at issuance"};
function addedMissing(id){ return ADDED_RECORDS[id].charAt(0).toUpperCase() + ADDED_RECORDS[id].slice(1) + " may be missing."; }
function viewSourceNotice(view, meta, reports){
  var added = (reports && view && view.adds || []).map(function(id){
    var state = freshnessState(reports[id], new Date()), name = "The " + REPORT_SOURCES[id].label + " report is ";
    if (state === "loading") return name + "loading. " + addedMissing(id);
    if (state === "unavailable" || state === "idle") return name + "unavailable. " + addedMissing(id);
    if (state === "stale" || state === "old") return name + "out of date. Check " + ADDED_RECORDS[id] + " in Accela.";
    return "";
  }).filter(Boolean).join(" ");
  if (added) return added;
  if (!view || !view.reportSchema || !meta || !meta.ok || (meta.schema || 0) >= view.reportSchema) return "";
  return "This older or unversioned copy cannot confirm full coverage for " + view.label +
    ". Close and reopen the current dashboard or load a new export. Loaded records remain available.";
}
// TRIAL-30 (D-03): a zero is shown only when it is known. While a report that
// decides a number cannot vouch for it, a zero reads "\u2026" (an answer is
// coming) or "\u2013" (none is); any other number stays as it is.
// The one test of whether a report can vouch for a zero, for every number on
// the page: it has a copy, its latest read did not fail, and it left no permit
// without a summary (that permit might belong in the count). A refresh over
// such a copy, an old copy and a downloaded file still can. "" when it can.
function sourceWait(meta){
  if (meta && meta.at && meta.ok && !meta.missingPermits && !meta.uncheckedSites) return "";
  return !meta || meta.loading ? "loading" : "missing";
}
// "loading", "missing" or "" for a set of reports. Where each adds records of
// its own, one still coming can bring some, so "loading" wins. Where every one
// is needed (`all`), nothing can be listed once one failed, whatever is coming.
function reportsWait(ids, reports, all){
  var waits = ids.map(function(id){ return sourceWait((reports || {})[id]); });
  return (all ? ["missing", "loading"] : ["loading", "missing"]).filter(function(w){ return waits.indexOf(w) >= 0; })[0] || "";
}
// The reports that decide which rows a view lists: its own, the one its count
// needs and, for Sign/Letter, the two that add records (`adds`). Never one that
// only adds details, such as contacts.
function viewListSources(rt){
  var def = reviewTypeDef(rt);
  return queueCountSources(def).concat(def.adds || []);
}
function viewWait(rt, reports){
  var def = reviewTypeDef(rt), wait = reportsWait(queueCountSources(def), reports, true);
  (def.adds || []).forEach(function(id){
    var added = sourceWait((reports || {})[id]);
    wait = wait === "loading" || added === "loading" ? "loading" : wait || added;
  });
  return wait || (onlineUnavailable(def) ? "missing" : "");
}
var COUNT_WAIT = {loading: {text: "\u2026", say: "loading"}, missing: {text: "\u2013", say: "not available"}};
function countText(n, wait){ return n || !wait ? String(n || 0) : COUNT_WAIT[wait].text; }
// What a screen reader hears for a number that is not known: an attribute for
// a number inside a button or label, or a hidden word in running text.
function countSay(text){
  return text === COUNT_WAIT.loading.text ? COUNT_WAIT.loading.say : text === COUNT_WAIT.missing.text ? COUNT_WAIT.missing.say :
    /\+$/.test(text) ? "at least " + text.slice(0, -1) : "";
}
function countHtml(n, wait){
  var text = countText(n, wait), say = countSay(text);
  return say ? '<span aria-hidden="true">' + text + '</span><span class="visually-hidden">' + say + '</span>' : text;
}
function setCount(el, n, wait){
  var text = countText(n, wait), say = countSay(text);
  el.textContent = text;
  if (say) el.setAttribute("aria-label", say); else el.removeAttribute("aria-label");
}

// 6.92 (staff request): one clear flag when the open view may be missing
// information. A view reads its own report, the companions that report
// brings (6.33: the issued permits' contacts and inspection summary), the
// reports it requires and, for Sign/Letter, the Assignments list. Any of
// them still loading with nothing to show, failed, out of date, bounded or
// unreadable is listed. A refresh running over a good copy is not: the
// copy still answers. Pure; text only (callers escape it).
function viewSourceIds(rt){
  var def = reviewTypeDef(rt), own = def.report || "main", ids = [own];
  function add(id){ if (id && REPORT_SOURCES[id] && ids.indexOf(id) < 0) ids.push(id); }
  reportCompanions(own).forEach(add);
  (((REPORT_SOURCES[own] || {}).contract || {}).depends || []).forEach(add);
  // Counts on the same screen can depend on a different list, e.g.
  // Intake on Ready To Issue and the Building Code exclusion on both.
  queueFamilySources(def).forEach(add);
  (def.adds || []).forEach(add);
  return ids;
}

var INCOMPLETE_TEXT = {
  "loading": function(){ return "is still loading"; },
  "not requested": function(){ return "is not loaded"; },
  "unavailable": function(){ return "could not be loaded"; },
  "stale": function(m, now){ return "could not be refreshed; the copy shown is from " + freshTime(m.at, now); },
  "old": function(m, now){ return "was last loaded " + freshAgo(m.at, now); },
  "partial": function(m){
    return m.missingPermits ? "has no summary for " + m.missingPermits +
      (m.missingPermits === 1 ? " issued permit" : " issued permits") : "lists only part of its records";
  },
  "dependency unavailable": function(){ return "is missing a report it needs"; },
  "unsupported": function(){ return "cannot be read by this version of the dashboard"; }
};

var SITE_UNCHECKED_WHERE = "Choose Building Plan Not Checked under Queue to see which.";
function viewCompleteness(rt, reports, now){
  var def = reviewTypeDef(rt), own = def.report || "main", adds = def.adds || [], out = [];
  reports = reports || {};
  viewSourceIds(rt).forEach(function(id){
    var meta = reports[id];
    // Another section's or another view's report not asked for yet is idle,
    // not missing, unless this view cannot be complete without it.
    if (id !== own && adds.indexOf(id) < 0 && meta && meta.requested === false && !meta.loading && !meta.at) return;
    if (meta && meta.loading && meta.ok && meta.at) meta = Object.assign({}, meta, {loading: false});
    var c = sourceCoverage(id, meta, now, reports), state = c.state, n = meta && meta.uncheckedSites || 0;
    var unchecked = n ? "could not be checked for " + n + (n === 1 ? " open record" : " open records") : "";
    if (!INCOMPLETE_TEXT[state]) {
      if (n) out.push({id: id, label: "Building plans", state: "incomplete records", text: unchecked, note: SITE_UNCHECKED_WHERE,
        detail: "Building plans " + unchecked + ". " + SITE_UNCHECKED_WHERE});
      return;
    }
    var label = (REPORT_SOURCES[id] || {}).label || id, usedBy = (REPORT_SOURCES[id] || {}).usedBy;
    // One notice for one report, whatever is wrong with it (7.65).
    var text = INCOMPLETE_TEXT[state](meta || {}, now) + (n ? ", and " + unchecked : "");
    // While a report loads this flag is the only notice (TRIAL-30), so it also
    // says what the banner above the list said until then: not while an
    // earlier copy is shown, nor when another report it needs has failed.
    var note = state !== "loading" ? "" : id === own ? (meta && meta.at) || viewWait(rt, reports) !== "loading" ? "" : "The " + (def.noun || "permits") + " appear here when they arrive."
      : adds.indexOf(id) >= 0 ? addedMissing(id) : "";
    out.push({id: id, label: label, state: state, text: text, note: note,
      detail: label + " " + text + (usedBy ? "; it is used for " + usedBy : "") + "."});
  });
  // Whole and current, but some of its records are not (TRIAL-118).
  var gaps = ((reports[own] || {}).ok && reports[own].unnamedRecords) || 0;
  if (gaps) {
    var ownLabel = (REPORT_SOURCES[own] || {}).label || own, gapText = "has a task without a name on " + gaps + (gaps === 1 ? " record" : " records");
    out.push({id: own, label: ownLabel, state: "incomplete records", text: gapText, note: "",
      detail: ownLabel + " " + gapText + ". Open the Check LM Workflow queue to see " + (gaps === 1 ? "it" : "them") + "."});
  }
  var schema = viewSourceNotice(def.adds ? Object.assign({}, def, {adds: null}) : def, reports[own], reports);
  if (schema) out.push({id: own, label: (REPORT_SOURCES[own] || {}).label || own, state: "unconfirmed",
    text: "cannot confirm full coverage", detail: schema});
  return out;
}

// One notice per cause (user test, December 2026): one failed refresh was said by
// the banner, the yellow flag and a badge. While the banner shows, it also says
// what else this view is missing and which other reports failed; the flag keeps
// only what is still loading, and a badge shows only for a source neither of
// them names. Pure; text only.
function bannerAlso(banner, list){
  // "Certificate Of Occupancy" within "Certificate Of Occupancy Contacts" is the
  // other report's name, not this one's (7.66).
  var names = Object.keys(REPORT_SOURCES).map(function(id){ return REPORT_SOURCES[id].label; })
    .concat(REVIEW_TYPES.map(function(v){ return v.label; }));
  var said = function(label){
    return names.reduce(function(text, n){
      return n !== label && n.indexOf(label) >= 0 ? text.split(n).join("") : text;
    }, banner).indexOf(label) >= 0;
  };
  return list.filter(function(x){
    return x.state !== "loading" && (x.state === "incomplete records" || !said(x.label));
  }).map(function(x){ return x.state === "incomplete records" ? x.detail : x.label + " " + x.text + "."; }).join(" ");
}

// The flag beside the count: says which source is incomplete and why, and
// only touches the DOM when its words change.
function syncPinWarning(){
  var failed = arrivalsOpen() ? !!ARR.problem : actionsOpen() ? actionSources().some(function(id){ return !!(REPORT_SOURCES[id] || {}).error; }) :
    viewSourceIds(reviewType()).some(function(id){ return !!(REPORT_SOURCES[id] || {}).error; });
  var barWarning = document.getElementById("barRefreshWarn");
  if (barWarning) barWarning.classList.toggle("hidden", !failed);
  document.getElementById("refreshPinWarn").classList.toggle("hidden", !failed);
}
function renderViewIncomplete(list){
  var el = document.getElementById("viewIncomplete");
  if (!el) return;
  // 7.81: the pinned Refresh Data is pressed far below this notice.
  syncPinWarning();
  var text = list.length ? [list.map(function(x){ return x.label + " " + x.text; }).join("; ") + "."]
    .concat(list.map(function(x){ return x.note; }).filter(Boolean)).join(" ") : "";
  if (el.getAttribute("data-text") === text) return;
  el.setAttribute("data-text", text);
  el.classList.toggle("hidden", !list.length);
  el.title = list.map(function(x){ return x.detail; }).join(" ");
  // Only the words are announced; the seconds beside them (syncSourceRefresh)
  // change too often to be read aloud each time.
  document.getElementById("viewIncompleteText").innerHTML = list.length ?
    '<span class="vi-ic" aria-hidden="true">\u26A0</span><strong>Incomplete information:</strong> ' + esc(text) : "";
}

// A source that needs no attention: not asked for yet, or current (or being
// refreshed) and read live. Old, downloaded, failed, unavailable or loading
// sources, and any answer not read live (the copy or report fallback), show.
function sourceIsQuiet(f, meta){
  // A report on its first load is named by the yellow flag or, when this view
  // does not read it, by the "Still loading" line (syncSourceRefresh).
  if (f.state === "idle" || f.state === "loading") return true;
  return (f.state === "current" || f.state === "refreshing") && !f.error && !!meta && meta.freshness === "live";
}

// What the banner says of the open view's own report ("" when nothing).
function viewBanner(id, reports, now){
  var f = reportFreshness(id, reports[id], now), view = reviewTypeDef(reviewType());
  // TRIAL-30: nothing to do about a report on its first load, so the yellow
  // flag says it alone. The banner is for what staff can act on.
  if (f.state === "loading") f = Object.assign({}, f, {banner: ""});
  // One of the reports that add records, still loading, is the yellow flag's.
  var settled = view.adds ? Object.assign({}, view, {adds: view.adds.filter(function(x){ return freshnessState(reports[x], now) !== "loading"; })}) : view;
  var notice = viewSourceNotice(settled, reports[id], reports);
  if (notice) f = Object.assign({}, f, {icon: f.banner ? f.icon : "\u26A0", banner: f.banner ? f.banner + " " + notice : notice});
  return f;
}

function renderReportStatus(viewReport){
  syncSourceRefresh();
  updateLoadedMeta(reviewType());
  syncContactNotes();
  // A freshness change alone can withdraw a suggested message.
  syncTemplateChoices(reviewType(), true);
  syncDrawerWarnings();
  renderLandUseAdvanceAlert();
  renderActions();
  var now = new Date(), reports = STATE.reports || {};
  var shown = reportsInSection(sectionOf(reviewType()));
  var id = viewReport || "main", f = viewBanner(id, reports, now), missing = viewCompleteness(reviewType(), reports, now);
  var flagged = f.banner ? missing.filter(function(x){ return x.state === "loading"; }) : missing;
  var named = missing.map(function(x){ return x.id; }).concat(f.banner ? [id] : []);
  // The banner also names the reports of other views that failed with it.
  var others = !f.banner ? [] : shown.filter(function(x){
    return named.indexOf(x) < 0 && ["stale", "unavailable"].indexOf(freshnessState(reports[x], now)) >= 0;
  });
  named = named.concat(others);
  var badges = Object.keys(REPORT_SOURCES).filter(function(id){ return shown.indexOf(id) >= 0; }).map(function(id){
    var f = reportFreshness(id, reports[id], now);
    // 6.21 (staff request): a chip shows only when its source needs
    // attention; while everything is live and current, the header's
    // "Loaded" time says it all. Quiet chips stay in the page (hidden) so
    // Support details and tests read the same facts.
    return '<span class="src-badge src-' + f.state + (id === viewReport ? ' is-view' : '') +
      (sourceIsQuiet(f, reports[id]) || named.indexOf(id) >= 0 ? ' src-quiet' : '') + '" data-report="' + esc(id) +
      '" data-state="' + f.state + '" title="' + esc(f.detail) + '" aria-label="' + esc(f.detail) + '">' +
      '<span class="src-ic" aria-hidden="true">' + f.icon + '</span>' +
      '<span class="src-name">' + esc(REPORT_SOURCES[id].label) + '</span> ' +
      '<span class="src-t">' + esc(f.short) + '</span></span>';
  }).join("");
  var box = document.getElementById("reportBadges");
  if (box && badges !== _freshHtml.badges) { box.innerHTML = badges; _freshHtml.badges = badges; }

  // Mark the view buttons whose report has a problem, so the department you
  // are not looking at still says something is wrong with it.
  document.querySelectorAll("#reviewTypes .seg-opt").forEach(function(label){
    var input = label.querySelector("input"), def = input ? reviewTypeDef(input.value) : null;
    var f = def ? reportFreshness(def.report || "main", reports[def.report || "main"], now) : null;
    var notice = def ? viewSourceNotice(def, reports[def.report || "main"], reports) : "";
    // 6.92: a companion the view reads that failed marks the button too.
    var missing = def ? viewCompleteness(def.id, reports, now).filter(function(x){
      return x.id !== (def.report || "main") && ["unavailable", "stale", "dependency unavailable", "unsupported", "partial"].indexOf(x.state) >= 0;
    }) : [];
    var warn = !!notice || missing.length > 0 || (!!f && (f.state === "stale" || f.state === "unavailable"));
    label.classList.toggle("src-warn", warn);
    label.title = notice || (warn ? [f && (f.state === "stale" || f.state === "unavailable") ? f.detail : ""].concat(missing.map(function(x){ return x.detail; })).join(" ").trim() : "");
  });
  // The section switch says the same for a section you are not in.
  document.querySelectorAll("#sectionSwitch .section-opt").forEach(function(label){
    var input = label.querySelector("input");
    // A supplementary source (the task list) has its own badge but does not
    // mark the whole section: the section's lists still work without it.
    var bad = (input ? reportsInSection(input.value) : []).filter(function(id){
      return !REPORT_SOURCES[id].section;
    }).map(function(id){
      return reportFreshness(id, reports[id], now);
    }).filter(function(fr){ return fr.state === "stale" || fr.state === "unavailable"; });
    label.classList.toggle("src-warn", bad.length > 0);
    label.title = bad.map(function(fr){ return fr.detail; }).join(" ");
  });

  renderViewIncomplete(flagged);
  var also = !f.banner ? "" : bannerAlso(f.banner, missing) +
    (others.length ? " Also failed, used by other views: " + others.map(function(x){ return REPORT_SOURCES[x].label; }).join(", ") + "." : "");
  var html = f.banner ? '<span class="src-ic" aria-hidden="true">' + f.icon + '</span>' +
    '<span class="src-msg">' + esc(f.banner + (also ? " " + also.trim() : "")) + '</span>' +
    '<span class="src-actions">' +
    (f.state !== "loading" ? '<button type="button" class="src-act" data-act="retry"' + (_loadInFlight ? ' disabled' : '') + '>Refresh Data</button>' : '') +
    (f.state !== "loading" && f.state !== "old" ? '<button type="button" class="src-act" data-act="file">Load Downloaded XML\u2026</button>' : '') +
    (f.error ? '<button type="button" class="src-act" data-act="help">Recovery Help</button>' : '') +
    '</span>' +
    (f.error && reports[id] && reports[id].message ? '<details class="src-details"><summary>Error Details</summary><pre>' +
      esc(reports[id].message) + '</pre></details>' : '') : "";
  var banner = document.getElementById("sourceBanner");
  if (!banner || html === _freshHtml.banner) return;
  var hadFocus = banner.contains(document.activeElement);
  banner.innerHTML = html; _freshHtml.banner = html;
  banner.className = "src-banner src-" + f.state + (html ? "" : " hidden");
  banner.setAttribute("data-report", id);
  if (hadFocus) (html ? banner : document.getElementById("q")).focus();
}
