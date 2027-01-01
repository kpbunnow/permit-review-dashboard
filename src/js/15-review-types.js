// ============================================================================
// REVIEW TYPES — the sections (Building Code Review, Site Plan Review) and
// the views within them (Building Code, Zoning, Sign, Historic, the Online
// Permits tab and its queues, Issued permits and its queues; Site Plan)
// ============================================================================
//
// Everything that differs between the views lives in the two tables below;
// the filters, the record layout, the age, the metrics panel, saved filters
// and the buttons themselves all read them. Before this table each of those
// had its own if/else chain over "plan" / "zon" / "sign" / "hist", and adding
// the Historic view meant finding and editing every one.
//
// ADDING A VIEW
//   * that reuses an existing review track (as Sign reuses Zoning's): add an
//     entry to REVIEW_TYPES. That is all.
//   * with a new review track: declare tasks (id/prefix/present/label) and
//     optional statusCategories, stageOwner, ageThresholds and priority in
//     REVIEW_TRACKS. Its report adapter fills those fields on the permit.
//     Shared selectors, rendering, search, filters and metrics use them.
//   * whose data comes from another report: register a REPORT_SOURCES
//     descriptor in 57-reports.js and a server endpoint (55-historic.js).
//   * as a queue inside another view's tab (chips above the list): give it
//     queueOf / queueLabel (and queueMain, why); the parent may set
//     queueSelfLabel. The fields are listed above REVIEW_TYPES
//     and in docs/FOUNDATION_READINESS.md ("Queues: several views in one
//     tab"); Issued permits and Online Permits are the worked examples.
//   * in a new SECTION (the switch in the header): add it to SECTIONS and
//     give its views that `section`. A section with one view shows no view
//     buttons. Site Plan Review is the worked example: its track (lu) has a
//     task LIST per record (taskList / categorize) instead of fixed task
//     fields, which is the pattern for any report with one row per task.
// Then add the view to tests/js/review-types.test.js and a browser scenario.
// The minimum steps, and how the synthetic view proves them, are in
// docs/ADDING_A_VIEW.md (7.12, plan R5).

// Review tracks: one per kind of review a permit can have. A track is what a
// view reads its category, reviewer, status date and comments from.
//   name       how the metrics panel names this review ("Building review ...")
//   otherName  how it names the review(s) a finished permit is still waiting on
//   others     those tracks, in the order to look for one that is open
//   tasks      field-prefix/presence descriptors for each review task
//   statusCategories / stageOwner / ageThresholds / priority override the
//              shared defaults only for this track.
//   taskList(p) / categorize(task) / present  instead of `tasks`: the track's
//              tasks are a list on the permit (any number of them), each
//              already holding label, status, reviewer, dept, date and
//              comments; categorize turns one into [category, sub].
//   ageDefault the limits for a stage with no ageThresholds entry (default
//              CONFIG.AGE_DEFAULT); {warn: null, alert: null} = never flag.
//   reviewerLabel / emptyStatus  how a task row names its person, and what it
//              says when the task has no status yet.
//   namesTasks whether a card's task line starts with the task's name. The
//              view button already names the task, so a track with one task
//              per permit leaves it off (5.97, staff request); "several"
//              names them only on a permit showing more than one (Historic:
//              Landmark and Local Historic, which staff also found repeated
//              the view button on a one-task card). Site Plan keeps the
//              name: there it IS the task, not the view.
//              Default: true for a task list or several fixed tasks.
//   pickup     the metrics' name for its permits at issuance (else "At Permit
//              Issuance"); false: nothing is ever "ready to issue" here, so the metrics
//              panel leaves that tile and column out.
//   kind       "record": the track lists items that are not reviews (a
//              record-oriented view's, F6); it never makes a record part of a
//              review list (recordListed). Default: a review track.
//   reviewSubs  false: Needs Review here is no plan review, so the Show row's
//              Assigned For Initial Review and Revision Received say nothing.
//   searchInRecord  true only for legacy tracks whose task names/people/raw
//              statuses are already indexed from the record fields. New
//              tracks default to indexing those values from their tasks.
//   suppress(p)  true: the record has no task on this track at all (plan on
//              a zoning-type permit; lu on a closed record).
//   readyOverride  a permit verified ready to issue shows Ready on this track
//              whatever its review status (Building Code and Zoning), unless
//              the review is Not Required and the permit is listed elsewhere
//              (reviewSetAside, 35-review-tasks.js).
//   rowValues(f, a)  a fixed-field track's row filter and age values; a
//              task-list track's come from its primary task (trackRowValues).
//   reviewersAttr / tasksAttr  the row attributes that list every task's
//              reviewer and name, for a track with several fixed tasks.
//   statusFromSub  sub-statuses shown in place of the task's status text.
//   emptyReviewer  what a task row says when nobody is named.
//   assigneeOnly  true: a task's Staff is who it is assigned to, and Unassigned
//              when nobody is; never the last person who acted.
//   clockBasis  what the age counts from when it is not a review's status date.
//   calendarAge  true: ages count calendar days, not business days.
//   startDate(p, t)  the task's own start date (else the record's intake).
//   taskOpen(t)  whether a listed task is current work (default: the Site
//              Plan rule, landUseTaskOpen).
var REVIEW_TRACKS = {
  plan: { name: "Building", otherName: "Zoning", others: ["zon"], readyOverride: true, searchInRecord: true,
    suppress: function(p){ return suppressesPlanTrack(p.record_id); },
    tasks: [{ id: "plan", prefix: "plan", present: "has_plan", label: "Building Code Review" }],
    // The row's filter and age values (recordFilterState, recordAgeState);
    // a task-list track's come from its primary task (trackRowValues).
    rowValues: function(f, a){ return { has: f.hasPlanActive, cat: f.planCatFilter, sub: f.planSubFilter,
      rev: f.planReviewer, days: a.planDays, stxt: a.planSTxt, waiting: a.planWait }; } },
  zon:  { name: "Zoning", otherName: "Building Code", others: ["plan"], readyOverride: true, searchInRecord: true,
    tasks: [{ id: "zon", prefix: "zon", present: "has_zon", label: "Zoning Review" }],
    rowValues: function(f, a){ return { has: f.hasZonActive, cat: f.zonCatFilter, sub: f.zonSubFilter,
      rev: f.zonReviewer, days: a.zonDays, stxt: a.zonSTxt, waiting: a.zonWait }; } },
  hist: { name: "Historic", otherName: "Building / Zoning", others: ["plan", "zon"], searchInRecord: true,
          reviewersAttr: "data-hist-revs", tasksAttr: "data-hist-tasks", namesTasks: "several",
          tasks: [{ id: "land", prefix: "land", present: "has_land", label: CONFIG.HISTORIC.TASK_LANDMARK },
                  { id: "hld", prefix: "hist", present: "has_hld", label: CONFIG.HISTORIC.TASK_HISTORIC }],
          rowValues: function(f, a){ return { has: f.hasHistActive, cat: f.histCatFilter, sub: f.histSubFilter,
            rev: f.histReviewer, days: a.histDays, stxt: a.histSTxt, waiting: a.histWait }; } },
  // Site Plan workflow tasks (56-land-use.js). No time limits yet (staff
  // asked for no warnings until they are agreed): ages are shown, never
  // flagged. A finished task says "Review done", as elsewhere.
  lu: { suppress: function(p){ return !landUseRecordOpen(p); }, name: "Site Plan", otherName: "", others: [], present: "has_lu", pickup: false,
        reviewerLabel: "Assigned To", assigneeOnly: true, emptyStatus: "Not Started",
        taskList: function(p){ return p.lu_tasks || []; },
        categorize: function(t, p){ return landUseCategory(t, p); },
        statusFromSub: [SUB_LM_APPLICANT],
        taskOpen: function(t){ return landUseTaskOpen(t); },
        ageThresholds: [{ cat: CAT_REV_DONE, warn: null, alert: null }],
        ageDefault: { warn: null, alert: null },
        // SP1 (7.20): rows draw only the lead task; others when first shown.
        drawTasks: "lead" },
  // Permits at Permit Issuance (59-issuance.js, roadmap C1): one task each,
  // categorized from the reported balance, invoicing, holds and other open
  // tasks. No time limits have been agreed, so ages are never flagged.
  iss: { reviewSubs: false, pickup: "Ready To Issue", name: "Issuance", otherName: "", others: [], present: "has_iss", namesTasks: false,
         reviewerLabel: "Assigned To", assigneeOnly: true, emptyStatus: "Not Started",
         startDate: issuanceStart, clockBasis: function(){ return "the Permit Issuance status date"; },
         taskList: function(p){ return p.iss_tasks || []; },
         categorize: function(t, p){ return issuanceCategory(t, null, p); },
         // The workflow status is context in Full details. The row and
         // clipboard always show the decision made by issuanceCategory.
         statusFromSub: ["Balance Due", "Needs Verification", "Ready To Issue", "Waiting On Building Permit", "Needs Professional"],
         // D-13 (maintainer, December 21, 2026): ages show, and none is
         // flagged until limits are agreed. Without this empty list the
         // review views' limits (CONFIG.AGE_THRESHOLDS) coloured these rows.
         ageThresholds: [],
         ageDefault: { warn: null, alert: null } },
  // Issued permits (59a-issued.js; roadmap S1, 6.10 trial): one item per
  // permit, issued in the last 7,306 days (7.85; 3,654 in 7.81, 2,193 in 7.80, 1,097 in 6.43, 90 at first)
  // and not closed. A record track (F6): nobody is assigned an issued
  // permit, so no queue, My work or review metric counts it as anyone's
  // work; the cards split the window by how recently it was issued.
  isd: { kind: "record", name: "Issued Permits", otherName: "", others: [], present: "has_isd", pickup: false,
         namesTasks: false, reviewerLabel: "Issued Permit", emptyReviewer: "Issued Permit", emptyStatus: "Status Not Reported",
         taskList: function(p){ return p.isd_item ? [p.isd_item] : []; },
         categorize: function(t){ return issuedCategory(t); },
         taskOpen: function(){ return true; },
         stageOwner: (function(){
           var o = {};
           o[CAT_NEEDS_REV] = o[CAT_ON_APPL] = o[CAT_REV_DONE] = "done";
           o[CAT_OTHER] = "other";
           return o;
         })(),
         // 6.36 (staff request): Days is calendar days since the permit was
         // issued, not business days; an issued permit is not waiting on staff.
         calendarAge: true, clockBasis: function(){ return "the issue date"; },
         ageThresholds: [], // record age is not a review deadline
         ageDefault: { warn: null, alert: null },
         // IWF-B (7.35): the status is the permit's workflow stage
         // ("Inspections"), not a result, so it is never green; the row's
         // line says what the latest inspection found and what is next.
         statusTone: "st-stage",
         lineHtml: function(p){ return issuedRowLineHtml(p, p.isd_item, STATE.today); } },
  // Online intake (59e-intake.js; 6.50 trial): one item per BLD record left
  // at an open Intake task. A record track (F6): it shows the Intake
  // task's assignee (6.98) but is not a review, so no review queue, My work or review
  // metric counts it. Ages are business days (from the date filed until a
  // status is set). 6.53: limits from CONFIG.INTAKE.AGE_LIMITS; Left at
  // Intake (sub INTAKE_LEFT_SUB) is never flagged.
  itk: { kind: "record", name: "Online Intake", otherName: "", others: [], present: "has_itk", pickup: false,
         startDate: function(p, t){ return t.filed; }, assigneeOnly: true,
         clockBasis: function(p){ return "the " + (p.itk_item.requestFrom || "Intake status date"); },
         statusFromSub: ["Waiting On Building Permit", "Building Permit Issued"],
         namesTasks: false, reviewerLabel: "Intake", emptyReviewer: "Not Assigned", emptyStatus: "New Submission",
         taskList: function(p){ return p.itk_item ? [p.itk_item] : []; },
         categorize: function(t){ return intakeCategory(t); },
         taskOpen: function(){ return true; },
         // Intake can have an assignee, but stays outside review workload
         // metrics. Its open state and display are independent of ownership.
         stageOwner: (function(){
           var o = {};
           o[CAT_NEEDS_REV] = o[CAT_ON_APPL] = o[CAT_IN_LINE] = o[CAT_REV_DONE] = o[CAT_READY] = "done";
           o[CAT_OTHER] = "other";
           return o;
         })(),
         ageThresholds: [
           { cat: CAT_NEEDS_REV, sub: INTAKE_LEFT_SUB, warn: null, alert: null },
           // 7.68: waiting for a building permit is nobody's delay at Intake;
           // once it is issued the age still counts from long before that.
           { cat: CAT_IN_LINE, warn: null, alert: null },
           { cat: CAT_READY, warn: null, alert: null },
           { cat: CAT_NEEDS_REV, warn: CONFIG.INTAKE.AGE_LIMITS.INTAKE.warn, alert: CONFIG.INTAKE.AGE_LIMITS.INTAKE.alert },
           { cat: CAT_ON_APPL, warn: CONFIG.INTAKE.AGE_LIMITS.NEEDS_INFO.warn, alert: CONFIG.INTAKE.AGE_LIMITS.NEEDS_INFO.alert }
         ],
         ageDefault: { warn: null, alert: null } },
  // Certificate of Occupancy (59i-certificates.js; 7.26 trial): one item per
  // issued BLDNRC / BLDNCC permit whose certificate task is not completed.
  // A record track (F6): nobody is assigned it, so no queue, My work or
  // review metric counts it. Days are calendar days since the certificate
  // task became active (7.41; since issue when the task start is not
  // reported), or since its status was set on a ready permit (7.81), never flagged.
  cof: { kind: "record", name: "Certificate Of Occupancy", otherName: "", others: [], present: "has_cof", pickup: false,
         namesTasks: false, reviewerLabel: "Certificate", emptyReviewer: "Certificate Of Occupancy", emptyStatus: "Not reported",
         taskList: function(p){ return p.cof_item ? [p.cof_item] : []; },
         team: "Clerical Staff",   // 7.93 (D-132): theirs together, and no one person's
         showsActor: true,   // 7.78: the Staff column names who set the task's status
         categorize: function(t){ return certificateCategory(t); },
         taskOpen: function(){ return true; },
         stageOwner: (function(){
           var o = {};
           // Waiting is still City work (accent pill); Ready to issue is the
           // clerk's to pick up (green), as on the Building Code view.
           o[CAT_NEEDS_REV] = o[CAT_ON_APPL] = o[CAT_IN_LINE] = o[CAT_REV_DONE] = "ours";
           o[CAT_READY] = "pickup";
           o[CAT_OTHER] = "other";
           return o;
         })(),
         calendarAge: true,
         startDate: function(){ return null; },   // never another report's intake date (D-30)
         ageThresholds: [],
         ageDefault: { warn: null, alert: null } }
};

// Is a task on a task-list track current work? The track's own lifecycle
// rule (taskOpen) where it declares one, else the Site Plan rule.
function trackTaskOpen(track, t){
  var def = REVIEW_TRACKS[track] || {};
  return def.taskOpen ? def.taskOpen(t) : landUseTaskOpen(t);
}

// Is a listed record shown in this view? Only a view that declares
// recordOpen (Site Plan: closed records stay out) can say no.
function viewRecordOpen(view, p){
  return !view.recordOpen || view.recordOpen(p);
}

// The sections, in the order of the switch in the header. Each view below
// belongs to one; the dashboard opens on the first.
var SECTIONS = [
  { id: "bcr", label: "Building Code Review" },
  { id: "lu", label: "Site Plan Review" }
];

// Building, Zoning and Sign file a permit at Permit Issuance under that
// stage's card. It used to be called "Permit Ready To Issue", but the stage
// alone does not make a permit ready: the card says where it is, and its
// sub-status says what the issuance evidence shows (roadmap R1, 5.79).
// Display only: saved filters keep the category value.
var AT_ISSUANCE_NAMES = (function(){ var n = {}; n[CAT_READY] = "At Permit Issuance"; return n; })();

// The Issued permits cards (6.38; twenty years since 7.85, by calendar days since issued)
// and their queue views. `why` starts each card's blurb in a queue view.
function issuedCategoryNames(){
  var n = {};
  n[CAT_NEEDS_REV] = "Issued In The Last 30 Days";
  n[CAT_ON_APPL] = "Issued 31\u201390 Days Ago";
  n[CAT_REV_DONE] = "Issued 91 Days To A Year Ago";
  n[CAT_READY] = "Issued Over A Year Ago";
  n[CAT_OTHER] = "Issued Date Unreadable";
  return n;
}
function issuedCategoryBlurbs(why){
  var b = {}, lead = why ? why + " " : "";
  b[CAT_NEEDS_REV] = lead + "Issued today or in the 30 calendar days before, and not closed.";
  b[CAT_ON_APPL] = lead + "Issued 31 to 90 calendar days ago, and not closed.";
  b[CAT_REV_DONE] = lead + "Issued 91 to 365 calendar days ago, and not closed.";
  b[CAT_READY] = lead + "Issued more than a year ago (up to twenty years), and not closed. Older, closed, withdrawn or revoked permits are not listed.";
  b[CAT_OTHER] = "The issued date could not be read. A missing issued date is a data error to correct in Accela.";
  return b;
}
// 6.43 (staff request): each queue's cards are statuses that suit it, like
// the review views' (In Line, Needs Review, ...), not the age cards: the
// view regroups its tasks (viewTasks) and names the cards. `cards` maps a
// category to [name, blurb]; categories it leaves out are hidden.
// `rule` is the queue's own test of one permit (the record selector applies
// it to every permit) and `reason` the row's first clause in that queue
// (59a-issued.js, IWF-B 7.35): rowReason is "" for a permit the queue does
// not list, so a row never explains a queue it is not in.
function issuedQueueView(id, label, why, regroup, cards, byInspections, rule, reason, todo){
  var names = {}, blurbs = {}, hide = [];
  CATEGORY_ORDER.forEach(function(cat){
    if (cards[cat]) { names[cat] = cards[cat][0]; blurbs[cat] = why + " " + cards[cat][1]; }
    else hide.push(cat);
  });
  return { id: id, label: label, track: "isd", templateScope: "issued", report: "issued", section: "bcr",
    queueOf: "issued", queueLabel: label, why: why,
    selector: id, reportSchema: 1, requires: ["hasisd"], excludes: [], loadOnOpen: true,
    noun: "permits", startLabel: "issued", approvedLabel: "Issued",
    detailLead: "inspections", detailSkip: ["noreview"],
    regroup: regroup, hideCategories: hide,
    // What the Action Center recommends for it (83a-intelligence-rules.js).
    todo: todo,
    // A queue picked by its inspections counts only once they have loaded.
    countsNeed: byInspections ? "issuedInspections" : "",
    dateHeading: "Issued", daysHeading: "Days Since Issue",
    rowReason: function(p, now){ return rule(p, now) ? reason(p, now) : ""; },
    categoryNames: names, categoryBlurbs: blurbs };
}
// The cards by where a permit's inspections stand. `none`, `since` and
// `booked` name the three; a queue that cannot hold one passes "".
function issuedInspectionCards(none, since, booked){
  var c = {};
  if (none) c[CAT_NEEDS_REV] = [none, "No inspection completed and none scheduled for today or later."];
  if (since) c[CAT_ON_APPL] = [since, "Inspected before; nothing scheduled for today or later."];
  if (booked) c[CAT_REV_DONE] = [booked, "An inspection is scheduled. The row says when."];
  c[CAT_OTHER] = ["Inspections Not Loaded", "The inspection summary has not loaded (or failed to). See the notice above."];
  return c;
}
function issuedFailedCards(){
  var c = {};
  c[CAT_NEEDS_REV] = ["Failed 31\u201390 Days Ago", "The failed inspection was 31 to 90 days ago."];
  c[CAT_ON_APPL] = ["Failed Over 90 Days Ago", "The failed inspection was more than 90 days ago."];
  // Shown only while something is in it. Before the summary arrives this
  // queue lists nothing, so it needs no "Inspections not loaded" (D-22).
  c[CAT_OTHER] = ["Failed, Date Not Reported", "The failed inspection has no date in Accela."];
  return c;
}

// The Intake and Needs Information queues' cards (6.51).
function intakeCardNames(){
  var n = {};
  n[CAT_IN_LINE] = "Waiting On Building Permit";
  n[CAT_NEEDS_REV] = "New Submissions";
  n[CAT_READY] = "Building Permit Issued";
  n[CAT_ON_APPL] = "Needs Information";
  return n;
}
function intakeCardBlurbs(){
  var b = {};
  b[CAT_IN_LINE] = "A trade permit (electrical, plumbing or HVAC) at Intake, linked to a building permit that has not been issued. Never marked late.";
  b[CAT_READY] = "A trade permit still at Intake whose building permit has been issued: continue its intake. New online submittals stay under New Submissions.";
  b[CAT_NEEDS_REV] = "Online Submittal at Intake with no request for more information: accept it, or ask for more.";
  b[CAT_ON_APPL] = "At Intake, waiting on the applicant: the Intake status is Add'l Info Req'd or Application Incomplete, or the record status is Additional Info Required.";
  return b;
}

// The views, in button order. The first is where the dashboard opens and
// where Reset returns.
//   id         stored in saved filters: never rename one that has shipped
//   label      the button text
//   track      which REVIEW_TRACKS entry it reads
//   requires   row flags (data-<flag>="1") a permit must have to be listed
//   excludes   row flags it must NOT have
//   recordPrefixes  (optional) record-number prefixes it lists; others are
//              left out (6.95: Online Permits lists BLD permits only)
//   approvedLabel  what "Approved - awaiting other review" is called here
//   templateScope  which email templates it offers (EMAIL_TEMPLATES `scope`;
//              default "main")
//   groupFilter  shows the district / landmark group pills and bubbles
//   report     the extra report the view depends on ("historic"), so an
//              empty view can say that report did not load
//   section    which SECTIONS entry it sits under
//   groupLabel the name of its group filter (groupFilter: district/landmark
//              groups of the permit; taskGroup(task): a value per TASK, e.g.
//              the department a land use task is assigned to)
//   hideCategories  status cards that never apply to this view (all of them: no cards)
//   queueOf    the id of the view whose tab this one is a queue of (no
//              button of its own; a chip and a Queue-list choice there)
//   queueLabel the queue's chip and Queue-list name (default label)
//   why        the queue chip's hover text
//   countsNeed a source the queue's count reads: its chip shows "\u2026"
//              until that source has loaded. On a queueSelfLabel parent it
//              is a second source its own chip waits for (6.55: Ready To
//              Issue reads "main" for its Building Code exclusion)
//   queueSelfLabel  the view is itself one of its queue chips, under this
//              name (6.51: Online Permits shows "Ready To Issue" beside
//              Intake and Needs Information)
//   queueMain  a queue view drawn among the main chips (with the parent's
//              own chip, after them); the others follow under "Clean-Up"
//   metricsExtra  a function returning more HTML for the view's Metrics
//              panel (6.53: the intake queues' daily counts)
//   categoryBlurbs  per-view card tooltips (default CATEGORY_BLURB)
//   noun / startLabel  "permits" / "intake" unless the view says otherwise
//   taskTypeParents parent type names that also match explicitly linked subtasks
//   readyQueue  offers the "LM ready to advance" Queue choice (Site Plan)
//   withoutTaskQueue  the Queue choice that lists them, where All views opens one
//   listsWithoutTask(p, preset)  true: this Queue choice lists the record
//              although it has no task to show (Site Plan's Check LM
//              workflow: landUseListedWithoutTask, D-44). recordOpen is not
//              asked for such a record, so the function itself must refuse a
//              closed one. Default: a record needs a task that passes the filters
//   quietCategories  cards shown only while a record is in them, as Other is
//   adds       other sources that add records of their own to this view, by id
//              (ADDED_RECORDS in 57-reports.js names them in its notices)
//   statusSubs  the Show row splits its Ready To Issue card by the status of
//              the certificate task (certificateSubs, 59i-certificates.js).
//   issuanceSubs  the Show row splits its At Permit Issuance card into Ready To Issue,
//              Balance Due and Needs Verification (ISSUANCE_SUBS), all read
//              from the issuance answer
//   hideOverdue  this view and its queues do not offer the Overdue Queue
//              choice: nothing there is ever overdue (Ready To Issue, D-29;
//              Issued permits and Certificate of Occupancy, D-46)
//   recordOpen(p)  false: a listed record is closed and not shown in this
//              view (Site Plan: landUseRecordOpen); default open
//   loadOnOpen  the view's report is fetched only while the view is open
//              (not with every refresh of its section); 6.10 Issued permits
//   taskTypeFilter  shows the task-type choice (a task-list track: Site
//              Plan); staff and type filters then match the same open task
//   categoryNames  per-view card names for shared categories (Issuance
//              calls Needs Review "Needs verification")
//   selector   the RECORD_SELECTORS entry choosing the records it can list
//              (default "review": records with a review track or a home
//              section). A record-oriented view names its own (32-records.js).
//   7.12 (plan R5): settings that replaced checks on a view id elsewhere:
//   keepSavedChoices  a saved filter or a switch to this view keeps the
//              choices it names even when nothing matches them yet (Site
//              Plan: a saved filter with no matches stays empty, plan R3)
//   loadedText(meta)  the "Loaded ..." line for this view, from its report's
//              status (Site Plan: landUseLoadedText); default the main one
//   statusDateLabel  the date-basis name of the status date (default
//              "Status date"; Needs information: "Waiting since")
//   sortGroup(p)  rows of the same age sort by this group (Records left at
//              Intake: by record status); age always decides first (7.42)
//   oldestFirst  the list starts with the oldest until staff choose an order
//              (Intake and Needs Information; ageDirection)
//   keepGroupsWhileWaiting  a saved choice of sortGroup values is kept while
//              the view's report is still loading
// Every field must be in VIEW_FIELDS below (with its aspect and type);
// viewDeclarationProblems refuses anything else. No other file may test a
// view id (tests/js/review-types.test.js scans for it): give the view a
// setting here instead. docs/ADDING_A_VIEW.md has the minimum steps.

var ISSUANCE_BUILDING_BLURB = "An electrical, plumbing or HVAC permit linked in Accela to a building permit that is not issued. Issue the building permit first; the row names it.";
// The category names of Ready To Issue and No-review issuance (one track,
// one readiness rule; only their blurbs differ).
function issuanceCategoryNames(){
  var n = {};
  n[CAT_IN_LINE] = "Waiting On Building Permit";
  n[CAT_NEEDS_REV] = "Needs Verification";
  n[CAT_NO_PROF] = "Needs Professional";
  n[CAT_ON_APPL] = "Balance Due";
  n[CAT_READY] = "Ready To Issue";
  return n;
}

// One eligibility rule for every Online Permits queue and count. Historic
// alone is allowed. Building Code and Zoning (including Sign) take priority.
function onlinePermitView(view){
  view.excludes = ["hasplan", "haszon"];
  view.countsNeed = "main";
  view.online = true;
  view.recordPrefixes = CONFIG.ONLINE_PERMIT_PREFIXES;
  return view;
}

// A queue that is gone, and the view that lists its records: filters saved in
// it open that view (normalizeSavedFilters).
var RETIRED_VIEWS = { noreview: "issue" };

var REVIEW_TYPES = [
  { id: "plan", categoryNames: AT_ISSUANCE_NAMES, label: "Building Code", track: "plan", report: "main", section: "bcr",
    requires: ["hasplan"], excludes: [], issuanceSubs: true,
    approvedLabel: "Approved – Zoning Review Due" },
  { id: "zon", categoryNames: AT_ISSUANCE_NAMES, label: "Zoning", track: "zon", report: "main", section: "bcr",
    // ZON-prefix permits are signs: they are listed under Sign instead.
    requires: ["haszon"], excludes: ["sign"],
    // 6.45 (staff request): no At Permit Issuance card here.
    hideCategories: [CAT_READY],
    // 7.93 (D-131): a permit at issuance that Building Code does not list has
    // no other list to say whether it can be issued. It is judged here, as in
    // Online Permits.
    issuanceHere: function(p){ return !reviewTypeFlagsMatch(permitMembershipRow(p), reviewTypeDef("plan")); },
    approvedLabel: "Approved – Building Review Due" },
  { id: "sign", categoryNames: AT_ISSUANCE_NAMES, label: "Sign/Letter", track: "zon", report: "main", section: "bcr",
    // Sign permits are zoning reviews, so the view reads the zoning track.
    // 6.87 (maintainer): Zoning Letters (ZONZL) are listed here too, so the
    // view is "Sign/Letter"; its id stays "sign" (saved filters store it).
    // 7.73 (D-106): and sign permits at Issuance, from the live issuance
    // answer. No sign permit or letter has a Building Code review, so no card
    // waits for one: Review Done shows only while a permit is approved and
    // not at Issuance yet, so the cards still add up.
    requires: ["haszon", "sign"], excludes: [], adds: ["tasks", "issuance"],
    quietCategories: [CAT_REV_DONE], issuanceSubs: true,
    categoryBlurbs: (function(){ var b = {}; b[CAT_REV_DONE] = "The Zoning Review is approved, and the permit is not at Issuance yet."; return b; })(),
    approvedLabel: "Review Done" },
  { id: "hist", label: "Historic", track: "hist",
    selector: "historic",
    requires: ["hashist"], excludes: [],
    // Its own approval, not one of a pair: no "other review due" suffix.
    approvedLabel: "Has Approved Tasks",
    templateScope: "hist", groupFilter: true, groupLabel: "District Or Landmark",
    // 6.45 (staff request): no Has approved tasks or Permit Ready To Issue
    // cards; Historic lists unfinished Historic work (6.40).
    hideCategories: [CAT_REV_DONE, CAT_READY],
    report: "historic", section: "bcr" },
  // 6.95 (maintainer, December 17, 2026): every Online Permits queue lists
  // BLD permits only, all submitted online, and never a permit the Building
  // Code view lists (excludes "hasplan"): that permit is worked there. Its
  // queues' chips wait for the main report, which says what Building Code
  // lists. Staff: "Permits in the building code section should never appear
  // in this group." ZON sign permits at issuance used to appear too.
  // 6.96 (maintainer): nor a permit the Zoning or Sign/Letter view lists
  // (excludes "haszon": both list permits with a Zoning review). Historic
  // permits stay: "Historic permits should show in the ready to issue list
  // when they qualify."
  // A trial until staff checked it against Accela (roadmap C1); accepted
  // and promoted in 5.94. Never rename the id "issue": saved filters store it.
  // 6.51 (staff request): the tab is Online Permits, the clerks' tab for
  // online submittals from Intake to issuance. Its three main chips are
  // Intake, Needs Information and At Permit Issuance (this view itself, at
  // Permit Issuance). Never rename the id "issue": saved filters store it.
  onlinePermitView({ id: "issue", label: "Online Permits", track: "iss", templateScope: "issuance", report: "issuance", section: "bcr",
    queueSelfLabel: "At Permit Issuance", hideOverdue: true,
    // 6.45 (staff request): a permit listed under Building Code is worked
    // there (its At Permit Issuance card), so Ready To Issue leaves it out.
    // That flag comes from the main report, so its chip waits for it too
    // (6.55: a cold start on an intake queue briefly counted those permits).
    requires: ["hasiss"],
    approvedLabel: "Review Done", hideCategories: [CAT_REV_DONE],
    categoryNames: issuanceCategoryNames(),
    categoryBlurbs: (function(){
      var b = {};
      b[CAT_IN_LINE] = ISSUANCE_BUILDING_BLURB;
      b[CAT_NEEDS_REV] = "Check fees, holds, prerequisites or missing information. Point at the status of a row, or open Full Details, for the reason.";
      b[CAT_NO_PROF] = "No licensed professional is listed on the record in Accela. Add one before issuing. A balance may be due as well; the row shows it.";
      b[CAT_ON_APPL] = "At Permit Issuance with a balance due and nothing else in the way.";
      b[CAT_READY] = "Balance $0, every fee invoiced, no holds, no other open tasks, no Plan or Zoning Review left unfinished (two that were never started do not count), a licensed professional listed and no linked building permit waiting to be issued, in current data. Confirm in Accela before issuing.";
      b[CAT_OTHER] = "Unrecognised status.";
      return b;
    })() }),
  // The queue No Review Needed (id "noreview", 5.95 to 7.66) listed a part of
  // this one again; D-100 took it away (RETIRED_VIEWS). Never reuse the id.
  // Online intake (6.50, trial; maintainer request December 11, 2026): BLD
  // records left at an open Intake task, for the clerical staff who handle
  // both intake and issuance. Its own source, loaded only while one of its
  // queues is open. Never rename the ids: saved filters store them.
  // 6.51 (staff request): three queues of the Online Permits tab
  // (queueOf "issue"). Intake: record status Online Submittal (the id
  // "intake" is the 6.50 queue, kept for saved filters); Needs Information:
  // waiting on the applicant; Records left at Intake: every other record
  // with an open Intake task (In Process, Issued, Withdrawn, ...), the
  // Intake tasks to close in Accela.
  // Needs Information and Intake Task Still Open have no status cards (D-99,
  // 7.66): every record of one falls in the same group, so the only card
  // repeated the queue's chip. Intake has three since 7.68 (D-101): new
  // submissions, and the trade permits whose building permit is not issued
  // yet, or is by now.
  onlinePermitView({ id: "intake", label: "Intake", track: "itk", report: "intake", section: "bcr",
    queueOf: "issue", queueLabel: "Intake", queueMain: true,
    why: "At an open Intake task: online submittals, and trade permits linked to a building permit",
    selector: "intake", reportSchema: 2, requires: ["hasitk"], oldestFirst: true,
    loadOnOpen: true,
    templateScope: "intake", metricsExtra: intakeTrendPanel,
    noun: "records", startLabel: "filed", approvedLabel: "Review Done",
    detailLead: "intake",
    hideCategories: [CAT_ON_APPL, CAT_REV_DONE, CAT_OTHER],
    categoryNames: intakeCardNames(),
    categoryBlurbs: intakeCardBlurbs() }),
  onlinePermitView({ id: "needinfo", label: "Needs Information", track: "itk", report: "intake", section: "bcr",
    queueOf: "issue", queueLabel: "Needs Information", queueMain: true,
    why: "At Intake, waiting on the applicant for more information",
    selector: "needinfo", reportSchema: 2, requires: ["hasitk"], oldestFirst: true, statusDateLabel: "Waiting Since",
    loadOnOpen: true,
    templateScope: "request", metricsExtra: intakeTrendPanel,
    noun: "records", startLabel: "filed", approvedLabel: "Review Done",
    detailLead: "intake",
    hideCategories: CATEGORY_ORDER,
    categoryNames: intakeCardNames(),
    categoryBlurbs: intakeCardBlurbs() }),
  onlinePermitView({ id: "intakeother", label: "Intake Task Still Open", track: "itk", report: "intake", section: "bcr",
    queueOf: "issue", queueLabel: "Intake Task Still Open",
    why: "Check each in Accela. Close its Intake task only if the permit has moved on",
    groupLabel: "Record Status", taskGroup: function(t){ return t.sub === INTAKE_LEFT_SUB ? t.recordStatus || "Status unknown" : ""; },
    selector: "intakeother", reportSchema: 2, requires: ["hasitk"],
    // Sorted by age, then record status (7.42); a saved status stays while the
    // report (or the Online Permits evidence) is not in yet.
    sortGroup: function(p){ return p && p.itk_item && p.itk_item.recordStatus || "Status unknown"; },
    keepGroupsWhileWaiting: true,
    loadOnOpen: true,
    templateScope: "other", metricsExtra: intakeTrendPanel,
    noun: "records", startLabel: "filed", approvedLabel: "Review Done",
    detailLead: "intake",
    hideCategories: CATEGORY_ORDER,
    categoryNames: (function(){
      var n = {};
      n[CAT_NEEDS_REV] = "Intake Task Still Open";
      return n;
    })(),
    categoryBlurbs: (function(){
      var b = {};
      b[CAT_NEEDS_REV] = "The Intake task is still open and the record is not an online submittal. Check it in Accela, and close the task only if the permit has moved on.";
      return b;
    })() }),
  // Issued-permit summary (roadmap S1, 6.10 trial; scope chosen by the
  // maintainer 2026-12-09). Never rename the id "issued": saved filters
  // store it.
  { id: "issued", label: "Issued Permits", track: "isd", templateScope: "issued", report: "issued", section: "bcr",
    selector: "issued", reportSchema: 1, requires: ["hasisd"], excludes: [], loadOnOpen: true, hideOverdue: true,
    noun: "permits", startLabel: "issued", approvedLabel: "Issued",
    // 6.36 (staff request): Full details leads with Inspections beside the
    // contacts, then the issued facts; no Reviews or team block.
    detailLead: "inspections", detailSkip: ["noreview"],
    // 6.46 (staff request): the age cards ("Issued in the last 30 days"
    // and so on) did not help; the six queues are above the list instead
    // (syncQueueChips). Only "Issued date unreadable" can still show, as it
    // is a data error to correct.
    hideCategories: [CAT_IN_LINE, CAT_NEEDS_REV, CAT_ON_APPL, CAT_REV_DONE, CAT_READY],
    // IWF-B (7.35): the columns name the clock they show.
    dateHeading: "Issued", daysHeading: "Days Since Issue",
    categoryNames: issuedCategoryNames(),
    categoryBlurbs: issuedCategoryBlurbs("") },
  // The Issued permits queues (6.38, staff request December 2026): choices in
  // the Issued permits tab's Queue list, each its own view (and record
  // selector, 32-records.js) over the same report and track. Never rename
  // these ids: saved filters store them.
  issuedQueueView("needinsp", "Needs Inspection",
    "Issued more than 90 days ago with no completed inspection.",
    issuedInspectionCategory, issuedInspectionCards("Not Scheduled", "", "Inspection Scheduled"), true,
    issuedNeedsInspection, issuedReasonNeedsInspection,
    {rule: "PI-ISD-NEEDINSP", kind: "staff", priority: 3, action: "Follow up: no inspection yet", unlessBooked: true}),
  issuedQueueView("nextinsp", "Needs Next Inspection",
    "The last completed inspection was more than 45 days ago, or its date is not reported.",
    issuedInspectionCategory, issuedInspectionCards("", "Nothing Scheduled", "Next Inspection Scheduled"), true,
    issuedNeedsNextInspection, issuedReasonNextInspection,
    {rule: "PI-ISD-NEXTINSP", kind: "staff", priority: 3, action: "Follow up: next inspection", unlessBooked: true}),
  issuedQueueView("failinsp", "Failed Inspection Needs Follow-Up",
    "The last inspection failed (Failed, Not Ready, No Access or Not Approved) more than 30 days ago, or its date is not reported, and no inspection is scheduled for today or later.",
    issuedFailedCategory, issuedFailedCards(), true,
    issuedFailedNeedsFollowUp, issuedReasonFailed,
    {rule: "PI-ISD-FAILINSP", kind: "staff", priority: 2, action: "Follow up on the failed inspection"}),
  issuedQueueView("expiring", "About To Expire",
    "Issued 21 to 24 months ago.",
    issuedInspectionCategory, issuedInspectionCards("Never Inspected", "Inspected, Nothing Scheduled", "Inspection Scheduled"), false,
    issuedAboutToExpire, issuedReasonAge,
    {rule: "PI-ISD-EXPIRING", kind: "deadline", priority: 2, action: "Follow up before it expires"}),
  // 6.43 (staff request).
  issuedQueueView("renewal", "Need Renewal Or Final Inspection",
    "Issued more than 24 and up to 28 months ago.",
    issuedInspectionCategory, issuedInspectionCards("Never Inspected", "Inspected, Nothing Scheduled", "Inspection Scheduled"), false,
    issuedNeedsRenewal, issuedReasonAge,
    {rule: "PI-ISD-RENEWAL", kind: "deadline", priority: 2, action: "Renew it, or finish the inspections"}),
  issuedQueueView("expired", "Expired Close Permit",
    "Issued more than 28 months ago and still on the list.",
    issuedInspectionCategory, issuedInspectionCards("Never Inspected", "Inspected, Nothing Scheduled", "Inspection Scheduled"), false,
    issuedExpiredToClose, issuedReasonAge,
    {rule: "PI-ISD-EXPIRED", kind: "staff", priority: 3, action: "Close the expired permit"}),
  // Certificate of Occupancy (roadmap CO1, 7.26 trial; rules decided by the
  // maintainer 2026-12-19): its own tab for the staff who issue
  // certificates. Never rename the id "co": saved filters store it.
  { id: "co", label: "Certificate Of Occupancy", track: "cof", templateScope: "certificates", report: "certificates", section: "bcr",
    selector: "co", reportSchema: 3, requires: ["hascof"], excludes: [], loadOnOpen: true, hideOverdue: true,
    noun: "permits", startLabel: "issued", approvedLabel: "Issued",
    // 7.41: staff asked for the age of the certificate task, not the permit.
    // 7.81: a ready permit counts from its status, so the heading is Date, as in
    // the review views; it said Task Active over an issue date too.
    daysHeading: "Calendar days since the date beside them. Point at the date to see which date it is.",
    detailLead: "certificate", detailSkip: ["noreview"],
    hideCategories: [CAT_IN_LINE, CAT_ON_APPL, CAT_REV_DONE], statusSubs: true,
    categoryNames: certificateCardNames(),
    categoryBlurbs: certificateCardBlurbs() },
  { id: "lu", label: "Site Plan", track: "lu", section: "lu", report: "landuse",
    requires: ["haslu"], excludes: [], taskTypeFilter: true, readyQueue: true,
    recordOpen: function(p){ return landUseRecordOpen(p); }, listsWithoutTask: landUseListedWithoutTask, withoutTaskQueue: "lmcheck",
    taskTypeParents: [CONFIG.LAND_USE.AGENCY_PARENT_TASK],
    approvedLabel: "Has Completed Tasks", templateScope: "lu",
    // A saved staff or department choice stays, matching nothing, when its
    // last open task closes (7.10); the loaded line names the report's scope.
    keepSavedChoices: true, loadedText: landUseLoadedText,
    groupLabel: "Department", taskGroup: function(t){ return t.dept || ""; },
    hideCategories: [CAT_READY], noun: "records", startLabel: "opened",
    categoryBlurbs: (function(){
      var b = {};
      b[CAT_IN_LINE] = "Not started and not assigned to anyone yet.";
      b[CAT_NEEDS_REV] = "With City staff: assigned, in review, or back from the applicant.";
      b[CAT_ON_APPL] = "Waiting on the applicant.";
      b[CAT_REV_DONE] = "This task is complete.";
      b[CAT_OTHER] = "Unrecognised status.";
      return b;
    })() }
];

// Only a view that names it has the Needs Professional card.
REVIEW_TYPES.forEach(function(view){
  var hidden = view.hideCategories || [];
  if ((view.categoryNames || {})[CAT_NO_PROF] || hidden.indexOf(CAT_NO_PROF) >= 0) return;
  view.hideCategories = hidden.concat(CAT_NO_PROF);
});

// ---- What a view declares (refactoring plan R5, 7.12) ----------------------
// Every field a REVIEW_TYPES entry may set, the part of the view it belongs
// to and its type. A view is its declaration: who it lists, which sources it
// reads, what it shows, how it filters, its cards, its sort and warnings and
// its email templates; no shared code tests a view's id. A field not listed
// here is refused (viewDeclarationProblems), so a misspelled setting fails a
// test instead of being silently ignored. Each field is described in the
// comments above REVIEW_TYPES.
var VIEW_FIELDS = {
  id: ["identity", "string"], label: ["identity", "string"], section: ["identity", "string"],
  track: ["eligibility", "string"], selector: ["eligibility", "string"], requires: ["eligibility", "array"],
  excludes: ["eligibility", "array"], recordPrefixes: ["eligibility", "array"], recordOpen: ["eligibility", "function"],
  online: ["eligibility", "boolean"],
  report: ["sources", "string"], reportSchema: ["sources", "number"], loadOnOpen: ["sources", "boolean"],
  countsNeed: ["sources", "string"], adds: ["sources", "array"], loadedText: ["sources", "function"],
  noun: ["fields", "string"], startLabel: ["fields", "string"],
  dateHeading: ["fields", "string"], daysHeading: ["fields", "string"], rowReason: ["fields", "function"], statusDateLabel: ["fields", "string"],
  approvedLabel: ["fields", "string"], why: ["fields", "string"], detailLead: ["fields", "string"],
  detailSkip: ["fields", "array"], metricsExtra: ["fields", "function"],
  groupFilter: ["filters", "boolean"], groupLabel: ["filters", "string"], taskGroup: ["filters", "function"],
  taskTypeFilter: ["filters", "boolean"], taskTypeParents: ["filters", "array"], readyQueue: ["filters", "boolean"], listsWithoutTask: ["filters", "function"], withoutTaskQueue: ["filters", "string"],
  hideOverdue: ["filters", "boolean"],
  keepSavedChoices: ["filters", "boolean"], keepGroupsWhileWaiting: ["filters", "boolean"],
  categoryNames: ["categories", "object"], categoryBlurbs: ["categories", "object"],
  hideCategories: ["categories", "array"], quietCategories: ["categories", "array"], regroup: ["categories", "function"], issuanceSubs: ["categories", "boolean"], issuanceHere: ["categories", "function"], todo: ["identity", "object"],
  statusSubs: ["categories", "boolean"],
  sortGroup: ["sort", "function"], oldestFirst: ["sort", "boolean"],
  templateScope: ["email", "string"],
  queueOf: ["queue", "string"], queueLabel: ["queue", "string"], queueMain: ["queue", "boolean"],
  queueSelfLabel: ["queue", "string"]
};
var VIEW_ASPECTS = ["identity", "eligibility", "sources", "fields", "filters", "categories", "sort", "warnings", "email", "queue"];

function viewFieldType(v){
  return Array.isArray(v) ? "array" : v === null ? "null" : typeof v;
}

// Everything wrong with one view's declaration, as sentences (none: it is
// complete). Names it uses must exist: its track, section, report, selector,
// email scope and parent queue.
function viewDeclarationProblems(view){
  var problems = [], id = view && view.id;
  if (!view || typeof id !== "string" || !/^[a-z]+$/.test(id)) return ["a view needs an id of lower-case letters"];
  Object.keys(view).forEach(function(k){
    var f = VIEW_FIELDS[k];
    if (!f) problems.push(id + ": " + k + " is not a view field");
    else if (viewFieldType(view[k]) !== f[1]) problems.push(id + ": " + k + " must be " + f[1]);
  });
  ["label", "track", "section", "requires", "excludes", "approvedLabel"].forEach(function(k){
    if (!(k in view)) problems.push(id + ": " + k + " is missing");
  });
  if (view.track && !REVIEW_TRACKS[view.track]) problems.push(id + ": track " + view.track + " is not a review track");
  if (view.section && !SECTIONS.some(function(s){ return s.id === view.section; })) problems.push(id + ": section " + view.section + " does not exist");
  if (!REPORT_SOURCES[view.report || "main"]) problems.push(id + ": report " + view.report + " is not a source");
  if (view.selector && !RECORD_SELECTORS[view.selector]) problems.push(id + ": selector " + view.selector + " is not a record selector");
  if (view.templateScope && !TEMPLATE_SCOPES[view.templateScope]) problems.push(id + ": email scope " + view.templateScope + " is not declared");
  if (view.queueOf && !REVIEW_TYPES.some(function(t){ return t.id === view.queueOf && t.id !== view.id; })) problems.push(id + ": queueOf " + view.queueOf + " is not a view");
  if (view.countsNeed && !REPORT_SOURCES[view.countsNeed]) problems.push(id + ": countsNeed " + view.countsNeed + " is not a source");
  return problems;
}

// One view's declaration, by aspect, with what it inherits filled in: the
// sources it reads (viewSourceIds), its track's age warnings and its email
// scope. Pure; the review-types test and docs read it.
function viewDeclaration(view){
  var out = {};
  VIEW_ASPECTS.forEach(function(a){ out[a] = {}; });
  Object.keys(view).forEach(function(k){ if (VIEW_FIELDS[k]) out[VIEW_FIELDS[k][0]][k] = view[k]; });
  var track = REVIEW_TRACKS[view.track] || {};
  out.sources.reads = viewSourceIds(view.id);
  out.sort.by = view.sortGroup ? "age, then group" : "age";
  out.warnings = {thresholds: track.ageThresholds || CONFIG.AGE_THRESHOLDS || [],
                  otherwise: track.ageDefault || CONFIG.AGE_DEFAULT,
                  businessDays: !track.calendarAge};
  out.email.templateScope = view.templateScope || "main";
  return out;
}

// A section with a `layout` (6.66; the Inspections section's "routes") has
// no REVIEW_TYPES views: it is a panel of its own, shown in place of the
// filter bar, the status cards and the permit list (CSS on
// html[data-layout]). The current view stays chosen underneath, so leaving
// the section returns to it with every filter as it was, and saved filters
// never store a layout section. registerLayoutSection adds one at run time
// (it exists only when its source is available); onOpen / onClose are its
// hooks.
var _layoutSection = "";

function sectionDef(id){
  for (var i = 0; i < SECTIONS.length; i++) if (SECTIONS[i].id === id) return SECTIONS[i];
  return null;
}

function registerLayoutSection(def){
  if (sectionDef(def.id)) return;
  SECTIONS.push(def);
  var sw = document.getElementById("sectionSwitch");
  if (!sw) return;
  var label = document.createElement("label");
  label.className = "section-opt";
  label.innerHTML = '<input type="radio" name="section" value="' + esc(def.id) + '"><span>' + esc(def.label) + '</span>';
  // `first`: the Action Center stands before the lists. SECTIONS keeps its
  // order: its first entry is what the dashboard opens on.
  sw.insertBefore(label, def.first ? sw.firstChild : null);
  label.querySelector("input").addEventListener("change", function(){ openLayoutSection(def.id); });
}

function layoutOpen(layout){ return !!_layoutSection && sectionDef(_layoutSection).layout === layout; }

function moveRefresh(id){
  var button = document.getElementById("refreshBtn"), host = document.getElementById(id);
  if (!host || !button) return;
  var focused = document.activeElement === button;
  host.appendChild(button);
  if (focused) button.focus({preventScroll:true});
}
function openLayoutSection(id){
  var def = sectionDef(id);
  if (!def || !def.layout || _layoutSection === id) return;
  closeLayoutSection();
  _layoutSection = id;
  moveRefresh("headerRefresh");
  document.documentElement.setAttribute("data-layout", def.layout);
  var radio = document.querySelector('input[name=section][value="' + id + '"]');
  if (radio) radio.checked = true;
  if (def.onOpen) def.onOpen();
}

function closeLayoutSection(){
  if (!_layoutSection) return;
  var def = sectionDef(_layoutSection);
  _layoutSection = "";
  document.documentElement.removeAttribute("data-layout");
  moveRefresh("barRefresh");
  if (def && def.onClose) def.onClose();
}

function sectionOf(rt){ return reviewTypeDef(rt).section || SECTIONS[0].id; }
function viewsInSection(section){
  return REVIEW_TYPES.filter(function(t){ return (t.section || SECTIONS[0].id) === section; });
}

function reviewTypeDef(rt){
  for (var i = 0; i < REVIEW_TYPES.length; i++) {
    if (REVIEW_TYPES[i].id === rt) return REVIEW_TYPES[i];
  }
  return REVIEW_TYPES[0];
}

function reviewTypeIds(){
  return REVIEW_TYPES.map(function(t){ return t.id; });
}

// Which review track a Review Type reads its status, reviewer and dates from.
function trackFor(rt){
  return reviewTypeDef(rt).track;
}

// Which email templates a Review Type offers (see EMAIL_TEMPLATES `scope`).
function templateScopeFor(rt){
  return reviewTypeDef(rt).templateScope || "main";
}

// Does this record row belong to the Review Type? The ONE membership test:
// the list filter and the metrics panel both use it, so they cannot disagree.
function inReviewType(r, rt){
  var def = reviewTypeDef(rt);
  if (!reviewTypeFlagsMatch(r, def)) return false;
  if (def.selector && def.selector !== "review") {
    var members = " " + (r.getAttribute("data-view-membership") || "") + " ";
    if (members.indexOf(" " + def.id + " ") < 0) return false;
  }
  return true;
}

// The flag and record-number part of that test, alone: the queue chips
// count a queue's selection with it (80-filtering.js), so a chip and its
// list agree.
// Evaluate once for the snapshot. A valid empty workflow can exclude
// nothing. An unavailable or incomplete workflow cannot prove membership.
function onlineScopeBlocked(reports, now){
  var main = reports && reports.main;
  return !sourceCoverage("main", main, now, reports).current || main.at > now;
}

function onlineUnavailable(view){
  return !!(view.online && STATE.onlineBlocked);
}

function reviewTypeFlagsMatch(r, def){
  if (onlineUnavailable(def)) return false;
  var flag = function(name){ return r.getAttribute("data-" + name) === "1"; };
  for (var i = 0; i < def.requires.length; i++) {
    if (!flag(def.requires[i])) return false;
  }
  for (var j = 0; j < def.excludes.length; j++) {
    if (flag(def.excludes[j])) return false;
  }
  return !def.recordPrefixes || recordHasPrefix(r.getAttribute("data-record-id"), def.recordPrefixes);
}
function recordHasPrefix(rid, prefixes){
  var id = clean(rid).toUpperCase();
  return prefixes.some(function(x){ return id.indexOf(x) === 0; });
}

// The Review Type buttons and the section switch, built from REVIEW_TYPES and
// SECTIONS (once, from init()). Every view's button exists; those of the
// other section are hidden (syncSectionUi).
function buildReviewTypeOptions(){
  var box = document.getElementById("reviewTypes");
  if (!box) return;
  box.innerHTML = REVIEW_TYPES.map(function(t, i){
    // A queueOf view keeps its (never shown) radio, so reviewType() and
    // saved filters work unchanged; it is chosen from the Queue list.
    return '<label class="seg-opt' + (t.queueOf ? ' seg-sub' : '') + '" data-section="' + esc(t.section || SECTIONS[0].id) + '"' +
      (t.queueOf ? ' data-queue-of="' + esc(t.queueOf) + '"' : '') + '>' +
      '<input type="radio" name="rt" value="' + esc(t.id) + '"' + (i === 0 ? ' checked' : '') + '>' +
      '<span>' + esc(t.label) + '</span></label>';
  }).join("");
  var queue = document.getElementById("queuePreset");
  if (queue) REVIEW_TYPES.forEach(function(t){
    if (!t.queueOf) return;
    var opt = document.createElement("option");
    opt.value = "view:" + t.id;
    opt.textContent = t.queueLabel || t.label;
    opt.setAttribute("data-queue-of", t.queueOf);
    opt.hidden = true;
    queue.appendChild(opt);
  });
  var sw = document.getElementById("sectionSwitch");
  if (sw) sw.innerHTML = SECTIONS.map(function(s, i){
    return '<label class="section-opt">' +
      '<input type="radio" name="section" value="' + esc(s.id) + '"' + (i === 0 ? ' checked' : '') + '>' +
      '<span>' + esc(s.label) + '</span></label>';
  }).join("");
}

// Show the selected view's section: its switch position, and only its own
// view buttons (none at all when the section has a single view).
function syncSectionUi(rt){
  var section = sectionOf(rt);
  // While a layout section is open, its switch position stays chosen.
  var radio = document.querySelector('input[name=section][value="' + (_layoutSection || section) + '"]');
  if (radio) radio.checked = true;
  var parent = reviewTypeDef(rt).queueOf || "";
  document.querySelectorAll("#reviewTypes .seg-opt").forEach(function(label){
    label.classList.toggle("hidden", label.getAttribute("data-section") !== section);
    var input = label.querySelector("input");
    // A queue view's tab is its parent's: shown selected while it is open.
    label.classList.toggle("is-current", !!parent && !!input && input.value === parent);
  });
  var wrap = document.getElementById("reviewTypes");
  if (wrap && wrap.parentNode) wrap.parentNode.classList.toggle("hidden", viewsInSection(section).filter(function(t){ return !t.queueOf; }).length < 2);
  document.documentElement.setAttribute("data-section", section);
}

// Whether a view lists reviews, which somebody is assigned to or that wait for
// an applicant. Records of another kind (REVIEW_TRACKS kind "record") are not.
function viewHasReviews(view){
  return (REVIEW_TRACKS[view.track] || {}).kind !== "record";
}
// Every chip needs its own report and any extra evidence its count reads.
// The whole family is visible together, whichever queue is selected.
function queueCountSources(view){
  return [view.report || "main"].concat(view.countsNeed ? [view.countsNeed] : []);
}
function queueFamilySources(view){
  var parent = view.queueOf || view.id, ids = [];
  REVIEW_TYPES.forEach(function(t){
    if (t.id === parent || t.queueOf === parent)
      queueCountSources(t).forEach(function(id){ if (ids.indexOf(id) < 0) ids.push(id); });
  });
  return ids;
}
