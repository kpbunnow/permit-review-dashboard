// ============================================================================
// CONFIG — all the locked decisions (originally ported from the v2 Python
// generator; see docs/archive/)
// ============================================================================

var CONFIG = {
  // Staff-approved fallback (2026-12-08): only an approval actor may stand
  // in for a missing assignee. Reopened and other statuses never qualify.
  APPROVAL_ASSIGNMENT_STATUSES: ["approved", "approved with conditions"],
  // 6.46: the most matching rows drawn at once; "Show more" adds this many
  // again. Only the Issued permits list (about 37,000) comes near it.
  LIST_PAGE_ROWS: 1000,
  WORK: {LARGE_REPORT: 1000, BACKUP_BYTES: 16000000, PAGE_SIZE: 30, MAX_EVENTS: 500, MAX_PERSONAL: 2000, MAX_SNAPSHOT_TASKS: 20000, NOTE_LENGTH: 2000},
  REPORT_TIMEOUT_MS: 160000,
  // Longest a Refresh holds the list unchanged waiting for every report
  // (PERF1 option A, 6.29); then whatever has arrived is drawn.
  REFRESH_HOLD_MS: 20000,
  // Coalesce sources finishing together; never wait for a slow companion.
  SOURCE_PAINT_BATCH_MS: 40,
  SOURCE_PAINT_EXTRA_TURNS: 4, // up to 160 ms more for bodies already arriving
  SOURCE_PROGRESS_MS: 3000,
  // Site Plan on "auto" (LAND_USE_SOURCE, 6.14) tries three bounded sources
  // in turn: the live query (60 s + 30), the daily copy (120 s + 30), then
  // the report server (120 s + 30): 390 s, and the server's single-flight
  // wait allows 5 s more. Keep a margin over that budget so a slow city PC
  // still sees the server's own answer (with its hint) rather than the
  // browser giving up first. Python tests check the margin.
  LAND_USE_REPORT_TIMEOUT_MS: 420000,
  // The active workflow on "auto" (serve_dashboard.py ACTIVE_WORKFLOW_SOURCE)
  // tries the database (up to 90 s) and then the report server (150 s): a
  // 240-second budget, plus the same 30-second margin. Python tests check it.
  ACTIVE_REPORT_TIMEOUT_MS: 270000,
  // Historic has the same choice (HISTORIC_SOURCE) and the same budget.
  HISTORIC_REPORT_TIMEOUT_MS: 270000,
  // A report loaded from the report server longer ago than this is marked
  // "Not refreshed recently": the dashboard is often left open all day (or
  // overnight), and statuses change under it. Downloaded files are always
  // marked, whatever their age, because they never update.
  REPORT_OLD_AFTER_MINUTES: 240,
  // --- Where the data comes from ---
  //
  // PROXY_URL: the dashboard is served by serve_dashboard.py running on
  // this same machine, which fetches SSRS on our behalf using your Windows
  // credentials. Same-origin, so no CORS and no browser prompts. This is
  // the normal path and needs no configuration.
  PROXY_URL: "/ssrs.xml",

  // The Historic report (permits with an active Landmark / Local Historic
  // review task), fetched through its own local endpoint. HISTORIC_XML_URL
  // must match HISTORIC_URL near the top of serve_dashboard.py. If this
  // report cannot be loaded, the other views still work.
  HISTORIC_PROXY_URL: "/historic.xml",
  // The live workflow-task list (serve_dashboard.DATABASE_VIEWS "tasks",
  // 5.70): who each review is assigned to NOW (roadmap A3). It must equal the
  // server's "/db/" + id + ".xml" (a test checks).
  TASKS_PROXY_URL: "/db/tasks.xml",
  // The server allows the query 60 s plus 30 s for PowerShell, and its wait
  // 5 s more; the page waits a little longer than that.
  TASKS_REPORT_TIMEOUT_MS: 110000,
  // The live issuance queue (DATABASE_VIEWS "issuance", 5.72; roadmap C1).
  ISSUANCE_PROXY_URL: "/db/issuance.xml",
  ISSUANCE_REPORT_TIMEOUT_MS: 110000,
  // The issued-permit summary (DATABASE_VIEWS "issued", 6.10; roadmap S1 trial).
  ISSUED_PROXY_URL: "/db/issued.xml",
  // 6.38: above the server's limit for the issued list (6.44: 150 seconds,
  // plus its 30-second margin before it gives up on the query).
  ISSUED_REPORT_TIMEOUT_MS: 200000,
  // The contacts on those permits (DATABASE_VIEWS "issued_contacts", 6.33),
  // loaded with the Issued permits view.
  ISSUED_CONTACTS_PROXY_URL: "/db/issued_contacts.xml",
  // Their inspection summary (DATABASE_VIEWS "issued_inspections", 6.39),
  // loaded with the view; the four Issued permits queues read it.
  ISSUED_INSPECTIONS_PROXY_URL: "/db/issued_inspections.xml",
  // Online intake (DATABASE_VIEWS "intake", 6.50 trial): BLD records left at
  // an open Intake task, loaded only while its queue is open. The server
  // allows the query 90 seconds plus its 30-second margin.
  INTAKE_PROXY_URL: "/db/intake.xml",
  INTAKE_REPORT_TIMEOUT_MS: 140000,
  // One permit's completed inspections (DATABASE_VIEWS "inspections", 6.33),
  // asked for when Full details opens on an issued permit. The server allows
  // the query 30 s plus 30 s for PowerShell, and its wait 5 s more.
  INSPECTIONS_PROXY_URL: "/db/inspections.xml",
  INSPECTIONS_TIMEOUT_MS: 70000,
  // Review history for the Metrics panel (DATABASE_VIEWS "history", 5.75;
  // roadmap D1). Read only when Metrics opens. The server allows the query
  // 90 s plus 30 s for PowerShell, and its wait 5 s more.
  HISTORY_PROXY_URL: "/db/history.xml",
  HISTORY_REPORT_TIMEOUT_MS: 140000,
  // Report a problem's connection checks (/diagnostics.json, SUP1 6.67): the
  // page stops waiting after this; the server's run carries on and keeps its
  // result for the next try. The report-server checks can each take a
  // minute when that server hangs.
  PROBLEM_CHECKS_TIMEOUT_MS: 180000,

  // The Site Plan report (Land Use Active Workflow Tasks): one row per active
  // workflow task on a land use record. It feeds the Site Plan Review section.
  // LAND_USE_XML_URL must match LAND_USE_URL near the top of
  // serve_dashboard.py. On "auto" the server reads the database first and
  // this report second; an exported XML file can still be loaded with "Load
  // XML reports".
  LAND_USE_PROXY_URL: "/landuse.xml",
  LAND_USE_XML_URL: "https://entreports.cityofmadison.com/ReportServer?/Prod/Local/Building+Inspection/Permits/Land+Use+Active+Workflow+Tasks&rs:Format=XML&rs:Command=Render",
  HISTORIC_XML_URL: "https://entreports.cityofmadison.com/ReportServer?/Prod/Local/Building+Inspection/Permits/ActiveLandmarkHistoricReviewPermits&rs:Format=XML&rs:Command=Render",

  // The issuance queue (59-issuance.js; report_scripts.ISSUANCE_SQL).
  ISSUANCE: {
    NAMESPACE: "DashboardPermitIssuance",
    // Source classes (X-Dashboard-Freshness) whose evidence may support
    // "Ready to issue" (roadmap R1). Unknown or daily-copy data cannot.
    READY_FRESHNESS: ["live"]
  },
  // Inspections section: projected inspector arrival times (59f-arrivals.js,
  // 59g-arrival-review.js; docs/PLAN_INSPECTION_ARRIVALS.md).
  //   ENABLED: forces the section on. Left false, the section appears when
  //   the server reports a real route source (arrivalsAvailable: the live
  //   route_day view, which the release's arrival_routes = live selects, or a
  //   developer's synthetic file); the placeholder source shows no section
  //   (plan R-UI-2: ship no empty tab).
  //   REFRESH_MINUTES: a route read older than this is marked stale.
  //   BADGE_MAX_AGE_MINUTES: after this long without a good read, badges
  //   stop showing times (R-UI-19).
  //   MODEL_STALE_DAYS: the server's calibration-age warning (21 days).
  //   GROUP_ORDER: inspector groups by their stops' category (10.3, Q-14).
  //   COMPLETED_WHEN_RESULT: a stop with a result counts as done. UNVERIFIED
  //   (Q-4): status and result meanings come from the IA0 intake.
  ARRIVALS: {
    ENABLED: false,
    FORMAT: "DashboardArrivalPredictions",
    SCHEMA: 1,
    ENGINE_CONTRACT: "arrival-engine-v1",
    NORMALIZATION_CONTRACT: "arrival-input-v1",
    STREET_ENGINE_CONTRACT: "arrival-street-engine-v1",
    STREET_NORMALIZATION_CONTRACT: "arrival-street-input-v1",
    REFRESH_MINUTES: 10,
    BADGE_MAX_AGE_MINUTES: 15,
    REQUEST_TIMEOUT_MS: 120000,
    MODEL_STALE_DAYS: 21,
    LOAD_AT_START: true,
    MAX_STOPS: 2000,
    MAX_REVIEW_RESULTS: 3000, // inspection_actuals' independent source budget
    // 6.82: an earlier day's row more than this many minutes from its
    // projection (either way) is drawn in red, to be looked at first.
    REVIEW_ALERT_MINUTES: 300,
    GROUP_ORDER: ["Building", "Electric", "Plumbing", "HVAC"],
    COMPLETED_WHEN_RESULT: true
  },
  // The issued-permit summary (59a-issued.js; report_scripts.ISSUED_SQL).
  //   WINDOW_DAYS must equal the query's window (1,097 days; a test checks). The
  //   status cards split it at RECENT_DAYS, MONTH_DAYS and YEAR_DAYS (calendar
  //   days since issued).
  ISSUED: {
    NAMESPACE: "DashboardIssuedPermits",
    // Its contacts (59b-issued-contacts.js; report_scripts.ISSUED_CONTACTS_SQL).
    CONTACTS: {
      NAMESPACE: "DashboardIssuedContacts",
      // The Contact panel's two headings for a permit only this view lists.
      LABELS: { contacts: "Professionals and contacts", designers: "Application contact" }
    },
    // The inspection summary of every listed permit (59d-issued-inspections.js;
    // report_scripts.ISSUED_INSPECTIONS_SQL, 6.39).
    INSPECTION_SUMMARY: {
      NAMESPACE: "DashboardIssuedInspections"
    },
    // Completed inspections (59c-inspections.js; report_scripts.INSPECTIONS_SQL).
    // A result type of APPROVED shows green, DENIED amber (Accela files
    // Failed, Not Ready, No Access and the like as DENIED).
    INSPECTIONS: {
      NAMESPACE: "DashboardInspections",
      MAX_ROWS: 500, MAX_BYTES: 2 * 1024 * 1024, MAX_VALUE_CHARS: 4000
    },
    // 6.38 (staff request): two years, so the inspection and expiry queues
    // below can see older permits. Cards: last 30 days, 31-90 days, 91 days
    // to a year, over a year. Must match ISSUED_CANDIDATE_FROM_SQL.
    // 6.43 (staff request): three years, for the renewal and close-out
    // queues; 1,097 days so the day exactly 36 months back is always listed.
    WINDOW_DAYS: 1097,
    RECENT_DAYS: 30,
    MONTH_DAYS: 90,
    YEAR_DAYS: 365,
    // The Issued permits queues (6.38, staff definitions, December 2026).
    // Ages are calendar days; "completed" is an inspection with a result
    // (as in Full details: Approved, Failed, No Access, ...).
    QUEUES: {
      NO_INSPECTION_AFTER_DAYS: 90,   // Needs Inspection: issued longer ago, nothing completed
      NEXT_INSPECTION_AFTER_DAYS: 45, // Needs Next Inspection: last completed longer ago
      FAILED_FOLLOW_UP_AFTER_DAYS: 30,// Failed Inspection Needs Follow-up
      FAILED_RESULT: "Failed",        // Accela's result text for a failed inspection
      FAILED_LONG_AGO_DAYS: 90,       // its cards (6.43): failed 31-90 days ago, or longer
      EXPIRE_FROM_MONTHS: 21,         // About To Expire: issued 21 to 24 months ago
      EXPIRE_TO_MONTHS: 24,
      // 6.43 (staff request): past 24 months up to 28 months, then past 28
      // up to 36 (the lower end belongs to the queue before).
      RENEWAL_FROM_MONTHS: 24,        // Need Renewal Or Final Inspection
      RENEWAL_TO_MONTHS: 28,
      EXPIRED_FROM_MONTHS: 28,        // Expired Close Permit
      EXPIRED_TO_MONTHS: 36
    }
  },
  // Online intake (59e-intake.js; report_scripts.INTAKE_SQL, 6.50 trial).
  // The maintainer's rules (December 11, 2026): every BLD record whose
  // Intake task is open is listed. It is in the Needs Information queue when
  // the Intake task status or the record status below says so (compared
  // ignoring case and spacing); otherwise in the Intake queue while the
  // record is an Online Submittal, and Left at Intake after that (6.51).
  // Spellings are as the December 11 counts showed them in Accela.
  INTAKE: {
    NAMESPACE: "DashboardOnlineIntake",
    ADDITIONAL_INFO_TASK_STATUSES: ["Add'l Info Req'd", "Application Incomplete"],
    ADDITIONAL_INFO_RECORD_STATUSES: ["Additional Info Required"],
    // The record status a fresh portal submittal carries. Any other record
    // status is shown on the row: an Issued or Withdrawn record still at
    // Intake is a task to close in Accela (the clean-up staff asked for).
    ONLINE_STATUS: "Online Submittal",
    // Age limits in business days (6.53, maintainer, December 11, 2026):
    // the row turns yellow at `warn` and red at `alert`. Intake: an online
    // submittal not yet accepted. Needs Information: waiting on the
    // applicant ("2 weeks" is 10 business days). Left at Intake (records
    // that moved on) is a clean-up list and is never flagged.
    AGE_LIMITS: {
      INTAKE: { warn: 3, alert: 5 },
      NEEDS_INFO: { warn: 7, alert: 10 }
    },
    // The Metrics panel's daily counts of the three queues, kept on each
    // computer (6.53): this many days.
    TREND_DAYS: 120,
    // The Contact panel's headings for a record only this queue lists.
    LABELS: { contacts: "Applicant and professional", designers: "Application contact" }
  },
  // Review history (91-history.js; report_scripts.HISTORY_SQL). The
  // definitions were proposed in December 2026 and accepted in staff testing
  // against Accela (5.94; a trial until then). Change them only with staff:
  //   DECISIONS: a status change to one of these is a decision, attributed
  //   to the person who made it. "info" opens an applicant wait.
  //   RESUBMISSIONS: the statuses that end an applicant wait (the next new
  //   submission after Additional Info Required).
  //   WINDOW_DAYS must equal the query's 180 days (a test checks).
  //   CACHE_MINUTES: how long a fetched history is reused before Metrics
  //   asks the server again.
  HISTORY: {
    NAMESPACE: "DashboardReviewHistory",
    SCHEMA: 1,
    WINDOW_DAYS: 180,
    CACHE_MINUTES: 10,
    // The query's hard bounds (5.87, roadmap F7; report_scripts.HISTORY_SQL,
    // a test keeps them equal): the most recently active task instances and
    // the earliest statuses of each. Used for the panel's wording only; the
    // rows themselves say when a bound was reached (Bounded / Truncated).
    MAX_TASKS: 40000,     // 15000 until 6.12: the live 180 days held 33,445 (Dec 9)
    MAX_ROWS: 100000,
    MAX_BYTES: 33554432,
    MAX_VALUE_CHARS: 8192,
    MAX_STATUSES: 100,
    DECISIONS: {
      "approved": "approve",
      "approved with conditions": "approve",
      "denied": "deny",
      "additional info required": "info",
      "additional info requested": "info"
    },
    RESUBMISSIONS: ["revision received", "revisions received", "resubmittal received"],
    // Statuses that end a task without a decision (5.76, roadmap R6): an
    // open applicant wait or re-review closes unmeasured, and a task
    // withdrawn before any decision is not "not decided yet".
    TERMINAL: ["withdrawn", "void", "voided", "cancelled", "canceled", "closed", "not required", "no review required"]
  },
  // The live workflow-task list (58-tasks.js; report_scripts.TASKS_SQL).
  //   TRACK_TASKS: the Accela task names behind each fixed review task (by
  //   REVIEW_TRACKS task id), compared without case or spaces. Check them
  //   against Accela if "Last action by" shows where "Assigned to" should.
  TASKS: {
    NAMESPACE: "DashboardWorkflowTasks",
    TRACK_TASKS: {
      plan: ["Plan Review"],
      zon:  ["Zoning Review"],
      land: ["Landmark Review"],
      hld:  ["Local Historic Review"]
    },
    // 6.87 (maintainer, December 14, 2026): Zoning Letters (record numbers
    // ZONZL; Permitting / Zoning / Zoning Letter, first opened December 7)
    // are not in the active workflow report's view, BI_PERMIT_ACTIVE_WORKFLOW
    // (0 rows), whose definition staff cannot see. Their workflow is Intake,
    // Zoning Review, Closed: no Plan Review and no Permit Issuance. This live
    // task list does read their open Zoning Review task, so a record with
    // one of these prefixes that no report lists is built from that task
    // (mergeTaskRows). Their ZON prefix (SIGN_PREFIXES) lists them under
    // Sign/Letter. Add a prefix only for a record type with the same
    // workflow, after checking that no report lists it.
    ADD_RECORD_PREFIXES: ["ZONZL"]
  },

  HISTORIC: {
    // The groups a Historic permit is shown under (a bubble in its header,
    // and a filter). A permit can belong to more than one: a district AND a
    // landmark designation. `field` is which report column is tested:
    // "district" matches when the district name CONTAINS `match`;
    // "designation" must EQUAL it (so "Landmark" does not also catch
    // "Adjacent to Landmark"). Both compare ignoring case. A district the
    // report names that is not listed here still gets a bubble and a filter
    // (its name, tidied), so a new district never silently disappears.
    GROUPS: [
      { label: "Marquette Bungalows",  field: "district",    match: "marquette bungalows" },
      { label: "Third Lake Ridge",     field: "district",    match: "third lake ridge" },
      { label: "First Settlement",     field: "district",    match: "first settlement" },
      { label: "Mansion Hill",         field: "district",    match: "mansion hill" },
      { label: "University Heights",   field: "district",    match: "university heights" },
      { label: "Landmark",             field: "designation", match: "landmark" },
      { label: "Adjacent to Landmark", field: "designation", match: "adjacent to landmark" }
    ],
    // The report's XML names itself (and its namespace) after the report. It
    // was renamed when the report moved, so BOTH spellings are accepted: the
    // current one first, then the old one with SSRS's "_x0020_" for spaces.
    NAMESPACES: ["ActiveLandmarkHistoricReviewPermits",
                 "Active_x0020_Landmark_x0020_Historic_x0020_Review_x0020_Permits"],
    REPORT_NAMES: ["ActiveLandmarkHistoricReviewPermits",
                   "Active Landmark Historic Review Permits"],
    // Where the "Historic or Landmark Application Instructions" email points
    // applicants (from the Preservation Planning team's own wording).
    PRESERVATION_EMAIL: "landmarkscommission@cityofmadison.com",
    PRESERVATION_PHONE: "608-266-6552",
    LINKS: {
      COA: "https://www.cityofmadison.com/dpced/planning/historic-preservation",
      LANDMARK_STANDARDS: "https://www.cityofmadison.com/dpced/planning/documents/historic-preservation/SOI.pdf",
      DISTRICT_STANDARDS: "https://www.cityofmadison.com/dpced/planning/documents/historic-preservation/Historic%20Districts%20Standards.pdf",
      DESIGN_STANDARDS: "https://www.cityofmadison.com/dpced/planning/documents/historic-preservation/2025_MadisonWI_DesignGuideline_r.pdf"
    },
    // Task names as they appear in the report's open-tasks column (TASKS).
    TASK_LANDMARK: "Landmark Review",
    TASK_HISTORIC: "Local Historic Review",
    // The district column now holds a number, not a name. (It used to read
    // like "2 Third Lake Ridge Local Historic District"; that still works.)
    DISTRICT_CODES: {
      "1": "Mansion Hill", "2": "Third Lake Ridge", "3": "University Heights",
      "4": "Marquette Bungalows", "5": "First Settlement"
    },
    // Preferred future SSRS data-element names. Positional exports remain
    // supported, but cannot prove text-to-text column swaps are safe.
    NAMED_COLUMNS: {
      RECORD_ID: "RecordID", ADDRESS: "Address", DISTRICT: "District", DESIGNATION: "Designation",
      DESCRIPTION: "Description", DESIGNER_NAME: "DesignerName", DESIGNER_PHONE: "DesignerPhone",
      DESIGNER_EMAIL: "DesignerEmail", BALANCE: "Balance", TASKS: "Tasks", INTAKE_DATE: "IntakeDate",
      LAND_REVIEWER: "LandmarkReviewer", LAND_STATUS: "LandmarkStatus", LAND_COMMENTS: "LandmarkComments",
      LAND_STATUS_DATE: "LandmarkStatusDate", REVIEWER: "HistoricReviewer", STATUS: "HistoricStatus",
      COMMENTS: "HistoricComments", STATUS_DATE: "HistoricStatusDate", CONTRACTOR_NAME: "ContractorName",
      CONTRACTOR_PHONE: "ContractorPhone", CONTRACTOR_EMAIL: "ContractorEmail",
      ACCELA_ID1: "AccelaID1", ACCELA_ID2: "AccelaID2", ACCELA_ID3: "AccelaID3",
      // Explicit workflow flags (database only, 5.66; roadmap A2): Y/N, or
      // missing when the task is not on the permit.
      LAND_ACTIVE: "LandmarkActive", LAND_COMPLETE: "LandmarkComplete",
      HIST_ACTIVE: "HistoricActive", HIST_COMPLETE: "HistoricComplete"
    },
    // What the Historic report's columns mean. That report names its columns
    // by position (cell0, cell1, ...), not by what they hold, so this table is
    // the only place that knows the layout. If the report is ever edited and
    // the columns move, the layout check in parseHistoricXml refuses the data
    // rather than showing the wrong thing; update this table to match.
    // Meanings were worked out from a real export and confirmed by looking at
    // the values; the empty ones in that export (cell11, cell12) are unused.
    COLUMNS: {
      RECORD_ID: "cell0", ADDRESS: "cell1", DISTRICT: "cell2", DESIGNATION: "cell3",
      DESCRIPTION: "cell4",
      DESIGNER_NAME: "cell5", DESIGNER_PHONE: "cell6", DESIGNER_EMAIL: "cell7",
      BALANCE: "cell8", TASKS: "cell9", INTAKE_DATE: "cell10",
      // The report carries TWO review tasks side by side: Landmark Review
      // (cell11-14) and Local Historic Review (cell15-18). A permit may have
      // either or both active; REVIEWER/STATUS/... below are the Local
      // Historic Review ones, LAND_* the Landmark Review ones.
      LAND_REVIEWER: "cell11", LAND_STATUS: "cell12", LAND_COMMENTS: "cell13", LAND_STATUS_DATE: "cell14",
      REVIEWER: "cell15", STATUS: "cell16", COMMENTS: "cell17", STATUS_DATE: "cell18",
      CONTRACTOR_NAME: "cell19", CONTRACTOR_PHONE: "cell20", CONTRACTOR_EMAIL: "cell21",
      ACCELA_ID1: "cell22", ACCELA_ID2: "cell23", ACCELA_ID3: "cell24",
      // Not in the positional report: only the named database columns carry
      // them, under these (non-positional) keys after normalization.
      LAND_ACTIVE: "LandmarkActive", LAND_COMPLETE: "LandmarkComplete",
      HIST_ACTIVE: "HistoricActive", HIST_COMPLETE: "HistoricComplete"
    }
  },

  // While the page is open it sends a tiny request to /ping this often (in
  // seconds). Only the desktop launcher uses it, and only as a fallback way to
  // tell the window has gone; see launch_app.py. 0 turns it off.
  HEARTBEAT_SECONDS: 20,

  // REPORT_XML_URL: the report's direct XML render URL. Used only by the
  // manual fallback (the "Open the permit report" link), which lets you
  // download the XML yourself and load it into the dashboard if the local
  // server can't reach SSRS for any reason.
  // ** This is the setting to update if the report ever moves. **
  // It must also match SSRS_URL near the top of serve_dashboard.py.
  REPORT_XML_URL: "https://entreports.cityofmadison.com/ReportServer?/Prod/Local/Building+Inspection/Permits/Permit_Active_Workflow&rs:Format=XML&rs:Command=Render",

  // --- Site Plan Review (56-land-use.js) ---------------------------------
  LAND_USE: {
    AGENCY_PARENT_TASK: "LM Agency Verification",
    // SSRS names the XML after the published report (spaces encoded as
    // _x0020_). Any of these is accepted; add a name here if the report is
    // published under another one.
    REPORT_NAMES: ["Land Use Active Workflow Tasks", "LandUseActiveWorkflowTasks",
                   "Land_Use_Active_Workflow_Tasks"],
    NAMESPACES: ["Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks",
                 "LandUseActiveWorkflowTasks", "Land_Use_Active_Workflow_Tasks"],
    // Headings for the two contacts the report carries, in the Contact panel.
    CONTACT_LABELS: { contacts: "Applicant", designers: "Responsible party" },
    // The window the Site Plan queries use (records opened in the last 30
    // days), named in the Site Plan view's notes.
    WINDOW_NOTE: "30-day record-open-date test window",
    KNOWN_WORK_STATUSES: ["in review", "assigned for review", "under review", "in progress", "not started", "application in line"],
    // How a land use task's status becomes a card category. PROVISIONAL:
    // written before a real export was available, from the usual Accela
    // workflow wording; check it against the report and adjust. The first
    // rule whose pattern matches the (lowercased) status wins. A task the
    // report marks complete is always "done". A blank status is "Needs
    // Review" once someone is assigned, "In Line" before that; any other
    // status not matched below counts as with the City ("needs").
    //   needs     - with City staff (Needs Review); sub "received" = back
    //               from the applicant, waiting to be looked at again
    //   applicant - waiting on the applicant (Revisions Needed)
    //   done      - this task is finished (shown as "Complete")
    STATUS_RULES: [
      // Missing plans are still with the applicant, never received revisions.
      { match: /\bnot (?:yet )?received\b|\bnot resubmitted\b/, cat: "applicant" },
      { match: /received|resubmitted/, cat: "needs", sub: "received" },
      // Negative/pending wording must never match a completion substring.
      { match: /\bnot (approved|accepted|verified|recommended|complete[d]?)\b/, cat: "needs" },
      { match: /\bincomplete\b/, cat: "applicant" },
      { match: /\b(approved|complete[d]?|no comments?|comments? (provided|sent|submitted)|recommended|accepted|verified|signed off|denied|issued|done)\b/, cat: "done" },
      { match: /resubmit|revision|revise|additional info|more info|incomplete|on hold|hold for|waiting on applicant|applicant/, cat: "applicant" }
    ]
  },

  // --- Accela linking ---------------------------------------------------
  // Accela offers two ways to open a record, and they have DIFFERENT
  // limits:
  //
  //   CLASSIC (CapTabSummary portlet) - the DEFAULT (MODE below), because
  //   it is the only true deep link. It needs the record's internal
  //   ID1/ID2/ID3 key (supplied by the report) AND classic-portlet
  //   permissions, which some accounts do NOT have; those users get
  //   "Access is denied ... (capTabSummary 8395R)".
  //
  //   V360 (modern interface) - built from the permit number alone:
  //     BLDNRC-2026-16325  ->  madison.bldnrc202616325
  //   (lowercased, non-alphanumerics removed, prefixed with the agency).
  //   It is an in-app route, not a deep link: opened cold, Accela bounces
  //   to its default space (see the note on MODE), so it is not used
  //   unless MODE is set to "v360".
  //
  // Only ONE route is offered (accelaLinkFor in 40-accela.js): the permit
  // number opens whichever MODE selects. To swap, change MODE below.
  ACCELA: {
    HOST: "https://madison-prod-av.accela.com",
    AGENCY: "madison",

    // In normal-browser mode, try this tab while browser policy permits.
    // A refused reuse switches to fresh isolated tabs for this session.
    // The desktop app's private profile uses an OS handoff, which cannot
    // reuse this reference.
    // Staff could open A -> B -> A in normal Edge, but another record
    // went blank after navigating to Workflow. Reuse is not a proven fix
    // for that Accela session/context failure (issue #124).
    // "_blank" explicitly requests independent tabs in browser mode.
    WINDOW_NAME: "accelaRecord",
    SERVICE_PROVIDER_CODE: "MADISON",

    // "classic" (CapTabSummary portlet), "v360" (modern interface), or
    // "custom" (use CUSTOM_URL_TEMPLATE below).
    //
    // CURRENTLY "classic" because it is the ONLY true deep link.
    // Tested 2026: the V360 address (#/core/spacev360/madison.<record>)
    // is an in-app route only - opened cold, or even reloaded with F5,
    // Accela bounces to the default space (madison.inspections). It works
    // only while navigating inside an already-loaded session, so it
    // cannot be linked to from outside.
    //
    // Classic requires the user to have access to the record summary
    // portlet. Users without it see "Access is denied ... (capTabSummary
    // 8395R)" - that is an Accela permissions request, not a dashboard
    // problem: the account needs the record summary portlet granted in
    // Accela (ask the Accela administrators), or that person can switch to
    // a module their account does have with ?module=... (see
    // applyModuleOverride in 40-accela.js).
    MODE: "classic",

    // Only used when MODE is "custom". Lets you try a different Accela
    // URL pattern without touching any code. Available placeholders:
    //   {slug}       permit number, lowercased, non-alphanumerics removed
    //                  BLDNRC-2026-13715 -> bldnrc202613715
    //   {record_id}  permit number exactly as shown  (URL-encoded)
    //   {agency}     the AGENCY value above           (madison)
    //   {id1} {id2} {id3}   Accela's internal record key parts
    //   {module}     the module for this record       (Contracts)
    // Example:
    //   "https://madison-prod-av.accela.com/portlets/web/en-us/#/core/record/{agency}/{slug}"
    CUSTOM_URL_TEMPLATE: "",

    // Used by CLASSIC links only. Prefix matching is longest-first.
    //
    // Accela validates this against THE MODULES EACH USER'S PROFILE CAN
    // ACCESS, not against the record. Testing the same permit
    // (26PER/00000/25278) across two staff accounts:
    //
    //   module        user A    user B
    //   Contracts     DENIED    works     <- the old default; broke user A
    //   Enforcement   works     works     <- current default
    //   Licenses      works     works
    //   (11 others)   DENIED    DENIED
    //
    // "Enforcement" is used because it is in the intersection - every
    // account tested can reach the record through it. If a new staff
    // member is denied, have them try each module with ?module=NAME (see
    // applyModuleOverride in 40-accela.js): if Enforcement fails but
    // Licenses works for them, either leave them on ?module=Licenses or
    // move the default to whatever all accounts share.
    // 2026-12-11: the maintainer's Permitting module passed A -> Workflow
    // -> B -> A where Enforcement returned HTTP 400. Support details lets
    // that profile remember its confirmed module without changing everyone's
    // historically compatible default or granting any new permissions.
    // 6.51 (maintainer request): Permitting is now everyone's default. A
    // person whose account cannot use it picks another module in Support
    // details (Enforcement or Licenses, from the table above); a module
    // someone already chose there is kept.
    DEFAULT_MODULE: "Permitting",
    MODULE_BY_PREFIX: {
      // "ZON": "Contracts"
      // Land use records use the same module as everything else. If they
      // turn out to live in another one, map their prefix here, e.g.
      // "LND": "Planning"
    },

    // Attribute names in the report XML that carry the three ID parts.
    // The first name found in a row wins, so several spellings are safe.
    // T_ID1/2/3 are what the Permit_Active_Workflow report supplies today.
    ID1_FIELDS: ["T_ID1", "ID1", "B1_PER_ID1", "PER_ID1", "CAP_ID1"],
    ID2_FIELDS: ["T_ID2", "ID2", "B1_PER_ID2", "PER_ID2", "CAP_ID2"],
    ID3_FIELDS: ["T_ID3", "ID3", "B1_PER_ID3", "PER_ID3", "CAP_ID3"]
  },
  // --- Email delivery ----------------------------------------------------
  // EMAIL_MODE decides how "Generate Template" opens a message:
  //
  //   "mailto" - a normal mailto: link. Works with CLASSIC Outlook.
  //   "owa"    - an Outlook on the web compose deeplink. Use this on
  //              machines migrated to NEW OUTLOOK (olk.exe), which does not
  //              reliably accept mailto parameters: the message opens blank,
  //              or nothing happens at all.
  //
  // Each person runs their own copy, so anyone can set this for their own
  // machine WITHOUT editing this file - visit the dashboard once with:
  //   http://localhost:8765/?email=owa       switch to new Outlook mode
  //   http://localhost:8765/?email=mailto    switch to classic Outlook mode
  //   http://localhost:8765/?email=reset     back to the default below
  // The choice is remembered in that browser. The header shows which mode
  // is active whenever it differs from the default.
  EMAIL_MODE: "mailto",

  // Compose endpoint used in "owa" mode. Opens in a new browser tab with
  // the recipients, subject and body already filled in.
  OWA_COMPOSE_URL: "https://outlook.office.com/mail/deeplink/compose",


  // Outlook installs differ in how they parse mailto links, which is why
  // "Generate Template" can work for one person and not another.
  //
  // EMAIL_SEPARATOR: how multiple recipients are joined.
  //   ";"  literal semicolon - what most Outlook builds expect (default)
  //   ","  comma - the RFC 6068 standard; some Outlook builds only accept
  //        this when "Commas can be used to separate multiple message
  //        recipients" is enabled (File > Options > Mail)
  // If multi-recipient emails misbehave for a user, try the other value.
  EMAIL_SEPARATOR: ";",

  // Replace typographic characters (bullets, en-dashes, curly quotes) with
  // plain ASCII before building the mailto link. Windows passes mailto
  // text through the system codepage, and multi-byte UTF-8 can arrive
  // garbled - or stop Outlook opening at all - on some machines.
  // Set to false only if every machine handles Unicode correctly.
  EMAIL_FORCE_ASCII: true,

  // The longest compose link that is handed to the mail program as it is.
  // Longer ones are commonly refused SILENTLY (the window just never opens, or
  // opens cut off; about 2,000 characters is the usual ceiling), so for a
  // message past this the full text is copied to the clipboard instead and
  // the draft opens with the recipients and subject filled in and a one-line
  // note in the body telling the user to paste. See planEmail.
  EMAIL_MAX_LINK: 1900,
  EMAIL_PASTE_NOTE: "Paste the message here (Ctrl+V). It was copied for you " +
                    "because it is too long to open in Outlook directly.",

  // Use CRLF line breaks in the body. Outlook expects %0D%0A; with bare
  // %0A some versions run the whole message together on one line.
  EMAIL_USE_CRLF: true,

  // Ages count business days (weekends and City of Madison holidays
  // excluded). Set to false to count plain calendar days instead.
  // NOTE: business days accrue roughly 30% slower than calendar days, so
  // the thresholds below are stricter than they look - 30 business days is
  // about 6 calendar weeks.
  COUNT_BUSINESS_DAYS: true,
  // Age chip thresholds, in BUSINESS days (weekends and City of Madison
  // holidays excluded; they become calendar days, and trigger sooner, if
  // COUNT_BUSINESS_DAYS is turned off). Different stages carry different
  // expectations: work sitting with a reviewer should turn yellow far
  // sooner than work waiting on an applicant.
  //
  // The first entry whose category (and sub-status, when one is given)
  // matches a permit's active review track wins, so specific rules must
  // come before general ones. Anything unmatched uses AGE_DEFAULT.
  AGE_THRESHOLDS: [
    // Waiting to be picked up by a reviewer
    { cat: "In Line For Initial Review",           warn: 15, alert: 30  },
    // With a reviewer now - the ball is in our court
    { cat: "Needs Review",                         warn: 5,  alert: 10  },
    // Waiting on the applicant to send revisions back
    { cat: "Revisions Needed",                     warn: 30, alert: 45  },
    // Approved, waiting to be collected and issued
    { cat: "Permit Ready To Issue",                warn: 60, alert: 120 },
    // THIS review is finished; the permit is held by the other review or
    // by payment. Never flag it - doing so penalises completed work and
    // buries the permits that do need attention. null = no threshold.
    { cat: "Approved \u2013 Awaiting Other Review", warn: null, alert: null }
  ],

  // Used for stages not listed above: "Approved" within Review Ongoing,
  // and "Other". Give either its own entry above if it needs one.
  AGE_DEFAULT: { warn: 15, alert: 30 },

  // A person's display name, when the automatic choice (the full spelling
  // Accela uses most often; 33-staff-names.js) is not what staff want. Key:
  // ANY spelling of the person ("Katie Mooney", "Katherine Mooney",
  // "Katie"); value: the name to show everywhere for them, e.g.
  //   "Katherine Mooney": "Katie Mooney"
  // Until 6.34 this was REVIEWER_ALIASES, which renamed the active workflow
  // report's partial names ("Christina M" to "Chrissy") at ingest only, so
  // the same person also appeared under the live list's full name. Those
  // partial names now resolve to the full name; the table starts empty.
  STAFF_DISPLAY_NAMES: {},

  // Who is holding the ball at each stage. This drives the metrics panel:
  // work marked "ours" is what the office can act on today, and is what
  // "needs attention" means. The rest is waiting on someone else, where
  // ageing is expected and not necessarily a problem.
  //   ours      - we owe the next move
  //   applicant - waiting on the applicant to send something back
  //   pickup    - approved; waiting to be paid for and collected
  //   done      - THIS review is finished; the permit is held by the other
  //               review track. Never counted as needing attention here.
  // Keys are "Category" or "Category|Sub-status"; the sub-status form wins.
  STAGE_OWNER: {
    "In Line For Initial Review":            "ours",
    "Needs Review":                          "ours",
    "Revisions Needed":                      "applicant",
    "Approved \u2013 Awaiting Other Review": "done",
    "Permit Ready To Issue":                 "pickup"
  },

  PHONE_DIAL_PREFIX: "9",
  PERMIT_ISSUANCE_PHRASE: "permit issuance",
  // Permit Issuance is the final workflow stage and always overrides review
  // categories. A former READY_OVERRIDES_TRACKS option was only honored by
  // summary counting; filters and metrics always treated these as ready.

  // Celebration dates, as "M/D" -> theme name. When a permit's intake date
  // falls on one of these (any year), its Building Code Review track gets
  // that theme's styling. Matching is month + day only, so it recurs every
  // year with no maintenance. Set to {} to switch the whole thing off.
  //
  // Themes available: "quest" (fantasy), "robot", "cake", "dog".
  // Each has a matching .bday-THEME rule in the stylesheet.
  CELEBRATIONS: {
    "4/5":   "quest",
    "4/11":  "robot",
    "8/21":  "cake",
    "11/15": "dog"
  },
  // Record-ID prefixes that suppress the Building Code (plan) track entirely
  PLAN_SUPPRESS_PREFIXES: ["ZON", "BLDCRZ", "BLDRRZ"],
  // Record-ID prefixes that count as Sign permits
  SIGN_PREFIXES: ["ZON"],
  // 6.95 (maintainer): the record-number prefixes the Online Permits tab
  // lists, in every queue. Only building permits are handled there.
  ONLINE_PERMIT_PREFIXES: ["BLD"],
  // 6.87: of those, the prefixes of Zoning Letters, badged "Letter" instead
  // of "Sign" in the Sign/Letter view.
  LETTER_PREFIXES: ["ZONZL"],
  // Pay portal URL used in "In Line For Review" email template
  PAY_PORTAL_URL: "https://elam.cityofmadison.com/CitizenAccess/Default.aspx",

  // Permit counter appointment booking, used in "Issue Permit Reminder".
  COUNTER_BOOKING_URL: "https://login.nowaitinside.com/booking/p880LWaKWiWXvKcTwrx1jf9B"
};

// Category constants (display order matters)
// Categories. "Review Ongoing" used to be one bucket holding three quite
// different situations - work sitting with a reviewer, work waiting on the
// applicant, and work this reviewer had already approved. Only the first is
// something staff can act on, so filtering to "ongoing" buried real work
// under permits that were already done. They are now separate categories:
// nothing is hidden, but each can be switched off independently, and
// "Save my filters" makes that choice stick.
var CAT_IN_LINE   = "In Line For Initial Review";
var CAT_NEEDS_REV = "Needs Review";
var CAT_ON_APPL   = "Revisions Needed";
var CAT_REV_DONE  = "Approved \u2013 Awaiting Other Review";
var CAT_READY     = "Permit Ready To Issue";
var CAT_OTHER     = "Other";
// The sub-status of a record left at Intake after its status moved on
// (6.53): a clean-up item, never flagged as late (59e-intake.js).
var INTAKE_LEFT_SUB = "Left at Intake";
var CATEGORY_ORDER = [CAT_IN_LINE, CAT_NEEDS_REV, CAT_ON_APPL,
                      CAT_REV_DONE, CAT_READY, CAT_OTHER];

var SUB_UNDER        = "Under Review";
var SUB_REV_RECEIVED = "Revision Received";
var SUB_REV_NEEDED   = "Revisions Needed";
var SUB_APPROVED     = "Approved";

// Status text -> [category, sub_status]. Keys lowercased + whitespace-collapsed.
// The sub-status is kept so the per-reviewer sub-filters still work.
var STATUS_TO_CATEGORY = {
  "assigned for review":        [CAT_NEEDS_REV, SUB_UNDER],
  "revision received":          [CAT_NEEDS_REV, SUB_REV_RECEIVED],
  "additional info required":   [CAT_ON_APPL,   SUB_REV_NEEDED],
  "additional info requested":  [CAT_ON_APPL,   SUB_REV_NEEDED],
  "resubmit":                   [CAT_ON_APPL,   SUB_REV_NEEDED],
  "failure to resubmit":        [CAT_ON_APPL,   SUB_REV_NEEDED],
  "approved":                   [CAT_REV_DONE,  SUB_APPROVED]
};

// Statuses that suppress a track entirely
var STATUS_INACTIVE = { "not required":1, "withdrawn":1, "closed":1 };

var CATEGORY_BLURB = {};
CATEGORY_BLURB[CAT_IN_LINE]   = "Submitted, not yet picked up by a reviewer.";
CATEGORY_BLURB[CAT_NEEDS_REV] = "With a reviewer now - assigned, or revisions " +
                                "received and awaiting re-review.";
CATEGORY_BLURB[CAT_ON_APPL]   = "Revisions requested \u2013 waiting on the applicant to send them back.";
CATEGORY_BLURB[CAT_REV_DONE]  = "This review is approved. The permit is held " +
                                "by the other review or by payment. The label " +
                                "names whichever review is still outstanding.";
CATEGORY_BLURB[CAT_READY]     = "Both reviews done - ready to issue.";
CATEGORY_BLURB[CAT_OTHER]     = "Unrecognised status.";

// Email templates — labels, subjects, body builders.
// body(p) receives the merged Permit object and returns the message text.
// A template with an "unavailable" string is not finished: it is shown
// disabled in the selector and refused by sendSelectedEmails.
// `scope` says which Review Type offers a template: "hist" for the Historic
// view only, "lu" for Site Plan Review, "intake" for the Online Permits
// intake queues; leave it off for the Building Code, Zoning and Sign views.
// The office's approved acceptance email (In Line For Review), offered in
// the review views and, since 6.53, in the Online Permits intake queues.
function inLineForReviewBody(p){
      var addr = p.address || "[ADDRESS]";
      var rid  = p.record_id || "[RECORD_ID]";
      var bal  = formatBalance(p.balance_due) || "[BALANCE]";
      return (
        "Your plan submittal for " + addr + " has been accepted and is in line for review.\n\n" +
        "Once your plan is reviewed, you will receive an email identifying whether the plans have been approved or what additional information is required for approval.  Permit Number " + rid + " has been assigned to your application.\n\n" +
        "In addition to the building plan review, the following items/reviews need to be completed before the permit can be issued:\n\n" +
        "\u2022  Zoning review \u2013 Zoning has been given the plans and will contact you directly if they are approved or additional info is needed.\n\n" +
        "\u2022  Payment \u2013 Your permit is already available to pay in your online account: " + CONFIG.PAY_PORTAL_URL + "\n" +
        "    Cost: " + bal + "\n\n" +
        "Once all the items above have been approved and completed, your permit will be emailed to you and work can begin."
      );
}

var EMAIL_TEMPLATES = [
  {
    id: "in_line",
    label: "In Line For Review",
    subjectFn: function(p){ return p.record_id + " - " + p.address + " - In Line For Review"; },
    body: inLineForReviewBody
  },
  {
    id: "addl_info",
    label: "Additional Information Needed",
    subjectFn: function(p){ return p.record_id + " - " + p.address + " - Additional Information Needed"; },
    // No approved wording yet. Until there is, this option is shown greyed
    // out and cannot be chosen: an unfinished template that still opens a
    // draft is one distracted click away from being sent to an applicant.
    // To finish it: write the body, then delete the "unavailable" line.
    unavailable: "Wording not written yet",
    body: function(p){
      return "[[ PLACEHOLDER - DO NOT SEND. The 'Additional Information Needed' " +
             "email template has not been written yet. Edit EMAIL_TEMPLATES in " +
             "src/js/10-config.js to add the wording. ]]";
    }
  },
  {
    id: "approved",
    label: "Plans Approved",
    subjectFn: function(p){ return p.record_id + " - " + p.address + " - Plans Approved"; },
    // No approved wording yet - see the note on "addl_info" above.
    unavailable: "Wording not written yet",
    body: function(p){
      return "[[ PLACEHOLDER - DO NOT SEND. The 'Plans Approved' email template " +
             "has not been written yet. Edit EMAIL_TEMPLATES in " +
             "src/js/10-config.js to add the wording. ]]";
    }
  },
  {
    id: "reminder",
    label: "Issue Permit Reminder",
    subjectFn: function(p){ return p.record_id + " - " + p.address + " - Issue Permit Reminder"; },
    body: function(p){
      var addr = p.address     || "[ADDRESS]";
      var rid  = p.record_id   || "[PERMIT NUMBER]";
      var desc = clean(p.description);
      // The description is optional in the report. When it's missing, drop
      // the separator too rather than emailing a dangling " - ".
      var subject = addr + " " + rid + (desc ? " - " + desc : "");
      return (
        "This is a reminder that the permit application for " + subject +
        " has been reviewed and approved but the permit has not yet been issued.\n\n" +
        "Please arrange to have the contractor book an appointment at our permit " +
        "counter to pay any outstanding fees and collect the approved plans so " +
        "the permit can be issued.\n\n" +
        "Book Permit Counter Appointment:\n" + CONFIG.COUNTER_BOOKING_URL
      );
    }
  },
  {
    // Historic view only. Wording from the Preservation Planning team's
    // "Historic or Landmark Application Instructions". Mail goes out as
    // plain text, so each link is written out under its name.
    id: "historic_instructions",
    scope: "hist",
    longMessage: true,           // past EMAIL_MAX_LINK: sent by copy-and-paste, see planEmail
    label: "Historic or Landmark Application Instructions",
    subjectFn: function(p){ return p.record_id + (p.address ? " - " + p.address : "") + " - Historic or Landmark Application Instructions"; },
    body: function(p){
      var H = CONFIG.HISTORIC;
      var rid  = p.record_id || "[RECORD NUMBER]";
      var addr = p.address   || "[ADDRESS]";
      var desc = clean(p.description) || "[DESCRIPTION]";
      return (
        "We have received your online application " + rid + " at " + addr + " for:\n\n" +
        desc + "\n\n" +
        "This property is in a local historic district or is a local landmark and may require a Certificate of Approval (COA) before the permit application can be approved and issued.  Your permit application cannot be processed or issued until the Preservation team has recorded their approval in the permit application.\n\n" +
        "Please review the links below for information on how to prepare your application. Applications will require, at least, pictures of existing conditions, a narrative scope of work, and a list of proposed materials or product specifications. Email submittals to the Preservation Planning Team at " + H.PRESERVATION_EMAIL + ".\n\n" +
        "How to Apply for a Certificate of Approval (COA)\n" + H.LINKS.COA + "\n\n" +
        "Local Landmarks:\n" +
        "Secretary of the Interior's Standards for Rehabilitation (PDF)\n" + H.LINKS.LANDMARK_STANDARDS + "\n\n" +
        "Local Historic Districts:\n" +
        "Historic District Standards (PDF)\n" + H.LINKS.DISTRICT_STANDARDS + "\n" +
        "Illustrated Design Standards (PDF)\n" + H.LINKS.DESIGN_STANDARDS + "\n\n" +
        "You may contact the Preservation team at " + H.PRESERVATION_EMAIL + " or " + H.PRESERVATION_PHONE + " (email is preferred).\n\n" +
        "Please be aware that the permit application will remain on hold until the Preservation team has granted approval.  Building Inspection staff cannot grant this approval.\n\n" +
        "Thank you,"
      );
    }
  },
  {
    // Site Plan Review has no template wording yet: a plain draft addressed
    // to the ticked contacts, with the record and address in the subject.
    id: "lu_blank",
    label: "Blank email",
    scope: "lu",
    subjectFn: function(p){ return p.record_id + (p.address ? " - " + p.address : ""); },
    body: function(){ return ""; }
  },
  // The Online Permits intake queues (6.53): the approved acceptance email,
  // and a plain draft for a request for more information until that wording
  // is approved.
  {
    id: "intake_in_line",
    label: "In Line For Review",
    scope: "intake",
    subjectFn: function(p){ return p.record_id + " - " + p.address + " - In Line For Review"; },
    body: inLineForReviewBody
  },
  {
    id: "intake_blank",
    label: "Blank email",
    scope: "intake",
    subjectFn: function(p){ return p.record_id + (p.address ? " - " + p.address : ""); },
    body: function(){ return ""; }
  }
];

// Which templates a Review Type offers: a template's `scope` matches a view's
// REVIEW_TYPES `templateScope` (templateScopeFor); no scope means "main",
// the templates every ordinary view shares.
function templateScope(t){ return t.scope || "main"; }

// A scoped template is only built into the records it can apply to.
var TEMPLATE_SCOPE_APPLIES = {
  hist: function(p){ return p.has_hist; },
  lu: function(p){ return p.has_lu; },
  intake: function(p){ return p.has_itk; }
};
function templateOfferedFor(t, p){
  var test = TEMPLATE_SCOPE_APPLIES[templateScope(t)];
  return test ? !!test(p) : true;
}

