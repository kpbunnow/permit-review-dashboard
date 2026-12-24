// ============================================================================
// STATE — the page's application state, in five groups (refactoring plan R3,
// 7.10). Nothing a decision rests on is kept on a page element: rows are
// found again by record identity (data-record-id), and the values below are
// keyed by it. Element properties hold only display memos (what was last
// drawn there); tests/js/app-state.test.js fails on any other.
// ============================================================================
//
// Source   what each report or database view last answered, and when:
//          STATE.reports (per source: at, ok, loading, error, freshness,
//          coverage; 57-reports.js), STATE.historic, STATE.loadedText,
//          STATE.serverVersion. Freshness ages with the clock and is read
//          again by the minute timer (D0-init.js); it is never stored as a
//          finished verdict.
// Record   the merged records of one snapshot and what is derived from them,
//          rebuilt by renderAll for every snapshot and checked against the
//          snapshot's own objects before reuse: STATE.records, STATE.byId,
//          STATE.permits (what the views' selectors list), the selector
//          answers (viewSelections), tasks (tasksFor), each row's filter
//          and age state (recordFacts), LM readiness (landReadinessFor),
//          the Online Permits scope check and the issuance evidence key.
//          Where a value came from travels with the record (recordFact,
//          32-records.js).
// View     what the person is looking at: the section and view radios, the
//          queue, filters, search and the age sort direction (STATE.ageDir),
//          each view's last choices while switching (_viewFilters,
//          71-saved-filters.js), and the tasks the filters picked for each
//          row (STATE.lineTasks, 36-record-facts.js). A refresh keeps every
//          choice that is still valid (captureFilterState/restoreFilterState
//          in 70-rendering.js); a Site Plan choice with no open tasks left
//          stays, marked "(no open tasks)", and matches nothing.
// Personal notes, follow-ups, acknowledgments and preferences, saved on this
//          computer: My work (WORK, 64-work-storage.js), saved filters,
//          Inspections defaults, theme and density.
// Display  scroll position, open details, focus and drawn batches: the
//          details window (_drawer, 75-drawer.js), open contact panels and
//          comments (captureRecordUi/restoreRecordUi, 62-record-ui.js), the
//          drawn row limit (_rowLimit) and the rows' sort ages for this
//          drawing (STATE.rowAges). All are keyed by record identity, so a
//          removed record leaves nothing of itself, and never another
//          record's details, on screen.

var STATE = {
  // Source
  reports: {},            // source id -> its last answer's meta (57-reports.js)
  historic: null,         // outcome of the Historic report load: {ok, rows, message}
  loadedText: "",         // "Loaded ..." line for the header
  serverVersion: null,    // the server's /version answer
  accelaLaunch: null,     // the last Accela link opened (Report a problem)
  // Record (one snapshot; renderAll)
  records: [],            // every merged record, by identity (F1)
  byId: null,             // record id -> record
  permits: [],            // the records the views' selectors list (insertion order)
  viewSelections: null,   // selector -> its answer for this snapshot
  viewSelectionUniverse: null,
  viewMembership: null,   // record -> the selector views listing it (viewMembershipIndex)
  today: new Date(),      // midnight of the snapshot's day; ages count to it
  tasks: null,            // record id -> track -> tasks (tasksFor)
  taskCacheDay: null,
  recordFacts: new Map(), // record id -> the row's filter and age state (recordFacts)
  landReadiness: null,    // record id -> LM readiness (landReadinessFor)
  onlineBlocked: false,   // Online Permits cannot verify its scope
  certificateCurrent: false,
  evidenceKey: null,      // which issuance evidence this snapshot used
  workTaskCache: null,    // My work's per-record answers for this snapshot
  workQualityCache: null,
  // View
  ageDir: 0,              // the age order staff chose: 1 = newest first, -1 = oldest first;
                          // 0 = none, each view starts in its own (ageDirection)
  lineTasks: new Map(),   // record id -> the task its line shows (36-record-facts.js)
  // Display
  rowAges: new Map(),     // record id -> what its row sorts on (rowSort)
  recordRanks: null,      // record id -> its place by number in this snapshot (tieOrder)
  dateOrders: null        // a shown date -> its number (tieOrder)
};
