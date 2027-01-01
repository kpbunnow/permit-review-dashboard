// Loads the inline <script> from Permit_Review_Dashboard.html into a Node
// vm sandbox and exposes its internal (IIFE-scoped) functions for testing.
//
// The shipped HTML is NOT modified. At load time we append one line just
// before the IIFE's closing "})();" that copies the named functions onto a
// sandbox global. document.readyState is "loading" and addEventListener is
// a no-op, so init() never runs and no DOM is needed.
//
// If you rename or remove a function listed in EXPORTS, update the list.
// If the script stops ending in "})();", update TAIL.

"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const HTML_PATH = path.join(__dirname, "..", "..", "Permit_Review_Dashboard.html");
const TAIL = "})();";

const EXPORTS = [
  'permitNumberHtml', 'linkedTextHtml',
  "compareSameAge", "tieOrder", "newestTie", "workQueueMatches", "defaultTask", "selectedTask", "noteSelectedTask", "clockTask", "recordClock", "recordFacts", "rowAge", "ageDirection", "recordSearchText", "sourceAgreement", "viewDeclarationProblems", "viewDeclaration", "VIEW_FIELDS", "VIEW_ASPECTS", "TEMPLATE_SCOPES", "templateScopeDef", "landUseLoadedText", "pageSourceExpectations", "sourceLoadPolicy", "viewMembershipIndex", "recordViewMembership", "selectorAllowsRecord", "daysBetweenUncached", "countFromIntake", "landReadinessFor", "landReadyCounts", "landUseRemainingText", "landSourceCurrent",
  "rowClock", "listCopyRow", "recordDataAttrs", "landUseReadyHtml", "landUseNoTaskWords", "visibleReviewTasks", "fmtDate",
  "viewSourceIds", "viewCompleteness", "reviewListsKnown", "answerReadAt", "arrivalFolded", "normalizeArrivalPrefs",
  "workflowFlag", "taskFlagFields", "taskCompleted", "taskFinished", "taskActive", "taskOutstanding", "taskSetAside", "taskRowOpen",
  "inspectionOutcome", "inspectionSummaryState", "inspectionTone", "issuedInspectionCategory", "taskAddsRecord",
  "listCopyCell", "listCopyTable", "copyRowLinked", "intakeItemFromRow", "LIST_COPY_COLUMNS", "SITE_PLAN_COPY_COLUMNS", "arrivalsDistinct", "arrivalStopStatus", "noStaffText", "landUseTagText", "landUseCopyText", "rowTaskName", "listCopyNote",
  "browserLine", "diagnosticsLines", "validDiagnostics", "validWorkerStats", "workerStatsLine", "problemCheckSummary", "problemAgeText", "problemReportText", "problemSubject", "notePageError", "PROBLEM", "PROBLEM_KINDS", "problemKind", "problemRecordId", "validSupportLog", "problemServerLogLines", "problemSelectionLines", "problemIncompleteLines", "problemSourceErrorLines", "problemErrorCode", "problemSetupLines", "problemTrailLines", "noteProblemAction", "PROBLEM_TRAIL", "problemUsageTop", "problemUsageKey", "problemUsageLines", "problemLocalStamp", "problemClock", "problemControlName", "problemControlValue",
  "openAccela", "openAccelaWindow", "inAppWindow", "accelaSupportLine", "applyModuleOverride",
  "scheduleReportPaint",
  "permitMembershipRow", "reviewTypeFlagsMatch", "queueChipCount", "renderRecordPlaceholder", "attributeRow", "taskCategoryMatches",
  "workChangesHtml", "workEventsForPerson",
  "filteredTasks", "workAdvice", "actionSnapshot", "workOwner", "workContextHtml", "workCardHtml", "workCompactRow", "listedWithoutTask", "taskStaff", "taskOwner", "actionStaffText", "actionKind", "UNREPORTED_STAFF", "staffFromTasks", "actionFindingPasses", "visitPopulation", "visitLearned", "visitJoin", "visitSharedNote", "visitSharedChanged", "visitSharedKeep", "visitSharedRefused", "SHARE", "visitAny", "visitCarry", "visitSince", "visitStates", "visitSharable", "visitWordCode", "VISIT_STATE", "VISIT_RECORD", "VISIT_ORDER", "visitRound", "visitRulesOf", "visitFromShared", "visitToShared", "visitClean", "isTeamName", "applicantLate", "findingIsOf", "calculateWorkTasks", "visitApart", "visitUndo", "visitNotes", "staffAlike", "actionCountsHtml", "visitSources", "staffName", "staffParse", "staffIndex", "combineStaffNames", "staffFirstCompatible", "tasksFor", "centralTimestamp", "landUseWindowNote", "buildSearchBlob", "permitInSection", "buildReviewerRoster", "workMergePersonal", "workMergeHistory", "workCommit", "workPersist", "WORK_BASE", "workQualityIssues", "renderWorkQuality", "validateWorkBackup", "mergeWorkBackup", "workBackup", "workDrillTask", "workCoordinationSummary", "workCoverage", "workTasks", "workDiff", "workDate", "workMatches", "workNext", "workHandoffs", "workTeamHtml", "workObservationContract", "workValidateHistory", "migrateObservationAliases", "workStorageMessage", "workPersonalKey", "workGroups", "workLoad", "observeWork", "workFirstSeen", "WORK", "landUseReadiness", "landUseTaskOpen", "taskMatchesQueue", "commitFileReports", "reportUtf8Bytes", "readReportBody", "sourceLoadPlan", "loadReports", "paintAvailableReports", "reportMeta", "REPORT_SOURCES", "combineReports", "parseReportFile", "reviewTasks", "taskAge", "taskColour", "primaryReviewTask", "blockingReviews", "permitInReviewType", "collectMetrics", "clean", "collapse", "esc", "parseDate", "workflowTime", "weekdaysBetween", "cityHolidays",
  "onlyRecipient", "suggestTemplate", "readyToIssueOrBalance", "certificatePresentation", "issuancePresentation", "issuanceDecision",
  "issuanceTextHtml", "drawerWhose", "bannerAlso", "pickupLabel", "CATEGORY_ORDER", "issuanceRowStatus", "taskSubChip", "taskCategory", "approvalAssignee", "certificateFinalApproved", "certificateStatusTitle", "certificateNoteHtml", "certificateSubs", "subChipCard", "subChipOpen", "subChipLabel", "scanLandUseRows", "daysBetween", "searchWords", "textHasTerm", "textHasAnyWord", "calendarDaysBetween", "dayStart", "fmtAddress", "celebrationFor", "fmtPhone", "phoneDigits", "phoneDialDigits", "phoneExtension", "healthCounts", "healthIdList", "healthNotes", "taskStatusText", "sourceIsQuiet", "REVIEW_TYPES", "REVIEW_TRACKS", "reviewTypeDef", "reviewTypeIds", "inReviewType", "categoryLabel", "templateOfferedFor", "errorSummary", "ageUrgency", "thresholdText", "emptyStateHtml", "histTaskList", "planEmail", "templateScope", "templateScopeFor", "defaultTemplate", "histTrack", "landTrack", "hldTrack", "histPrimary", "histReviewersFor", "histGroupsFor", "histDistrictName", "parseHistoricXml", "mergeHistoricRows", "historicLayoutProblem", "trackFor", "thresholdsFor", "drawerHtml", "drawerWarningsHtml", "drawerIdentHtml", "drawerActionsHtml", "reviewFlagsHtml", "SECTIONS", "viewsInSection", "sectionOf", "reportsInSection", "landUseCategory", "parseLandUseXml", "mergeLandUseRows", "luStreet", "luContactName", "landUseRootMatches", "reportFreshness", "freshnessState", "mergeHistoricRow", "fetchRecoveryText", "parseTasksXml", "parseSourceRows", "scanSourceRows", "reportLimitError", "reportRootMatches", "flashLabel", "mergeTaskRows", "taskAssignment", "parseIssuanceXml", "mergeIssuanceRows", "issuanceCategory", "parseIssuedXml", "mergeIssuedRows", "parseIntakeXml", "mergeIntakeRows", "parseCertificatesXml", "mergeCertificateRows", "parseCertificateContactsXml", "mergeCertificateContactRows", "certificateContactsRootMatches", "certificateVerdict", "certificateDataCurrent", "setCertificateVerdict", "certificateItemFromRow", "parseCertificateLinks", "certificateDetailHtml", "certificateCategory", "certificateStatusText", "intakeCategory", "intakeDetailHtml", "intakeNeedsInfo", "intakeQueue", "intakeItemQueue", "mergeMainSnapshot", "assignmentLabel", "historicNeedsReview", "addContact", "intakeTrendWith", "intakeTrendHtml", "intakeTrendObservation", "observeIntakeTrend", "dateKey", "viewFamily", "issuedCategory", "issuedDetailHtml", "issuedMonthsBefore", "issuedInspectionSummary", "viewTasks", "regroupTasks", "copyListTask", "contactRowsInOrder", "textHasWords", "shellPrint", "issuedInspectionCategory", "issuedFailedCategory", "issuedInspectionFacts", "issuedResultOutcome", "issuedAgo", "issuedMonthsAgo", "issuedNextText", "issuedItemForDay", "issuedRowLineHtml", "issuedDetailInspectionsHtml", "issuedReasonNeedsInspection", "issuedReasonNextInspection", "issuedReasonFailed", "issuedReasonAge", "issuedNeedsInspection", "issuedNeedsNextInspection", "issuedFailedNeedsFollowUp", "issuedAboutToExpire", "issuedNeedsRenewal", "issuedExpiredToClose", "syncListHeadings", "issuanceReasons", "issuanceRecordReasons", "issuanceStart", "issuanceUsesFiled", "issuanceEvidence", "issuanceVerdict", "onlineScopeBlocked", "issuanceEvidenceKey", "sourceContext", "schemaProblem", "recordIdentity", "recordNumberKey", "identityConflict", "identityConflictText", "accelaLinkFor", "sameRecord", "mergeRecordFacts", "recordIndex", "findRecord", "markSource", "recordSources", "recordHome", "recordListed", "recordFact", "factsOf", "recordLifecycle", "subjectId", "attachSubject", "subjectsOf", "childSubjects", "ELIGIBILITY_RULES", "eligibility", "RECORD_SELECTORS", "selectRecords", "viewRecords", "selectViewRecords", "DETAIL_SECTIONS", "detailSectionsHtml", "sourceCoverage", "perfSource", "perfFilter", "perfP95", "perfSummaryLines", "supportSourceName", "supportSourceSummary", "supportLoadState", "errorLocation",
  "workOpen", "workOwner", "trackTaskOpen", "reviewsTableHtml", "statusPillHtml", "trackNamesTasks", "viewSourceNotice", "reportsWait", "viewWait", "countText", "countHtml", "countbarHtml", "viewListSources",
  "migrateWorkKeys", "liveTasksFor", "compareLiveTasks", "workflowTaskFromRow",
  "HISTORY", "historyEnsure", "parseHistoryXml", "historyTrackFor", "historyStatusKind", "historyInstances", "historyScope", "historyMedian", "historyMetrics", "historyHtml",
  "isSignPermit", "suppressesPlanTrack", "categorizeStatus", "formatBalance",
  "makePermit", "mergeRow", "permitCategories", "planTrack", "zonTrack",
  "statusDisplay", "NEEDS_REVIEW_SUBS", "ISSUANCE_SUBS", "SUB_ISS_READY", "SUB_ISS_BALANCE", "SUB_ISS_BUILDING", "SUB_ISS_PROFESSIONAL", "CAT_NO_PROF", "CAT_IN_LINE", "CAT_NEEDS_REV", "CAT_ON_APPL", "CAT_REV_DONE", "CAT_READY", "CAT_OTHER", "SUB_UNDER", "SUB_REV_RECEIVED", "EMAIL_WORDING", "ALL_EMAIL_TEMPLATES", "templateViews", "projectEmailTemplates", "templateFilterMatches", "defaultTemplate",
  "splitEmails", "mailtoHref", "autoTickDoubt", "accelaV360Url",
  "safeDecode", "searchAllWithoutTask", "trackCommentsHtml", "parseReportXml", "cleanServerVersion", "EMAIL_TEMPLATES", "emailChoices", "emailRender", "emailFields", "searchAllMatches", "searchAllHtml", "searchAllScope", "searchAllViewName", "searchAllViewsFor", "viewRecordOpen", "emailIssue", "emailNeedsFilling", "emailClean", "buildComposeUrl", "renderOneRecord", "workPersonText", "renderContactPanel", "contactNote", "contactState", "noContactOnFile", "freshTime", "metricsHtml",
  "recordFilterState", "recordAgeState", "normalizeSavedFilters", "sameFilters", "STATE", "CONFIG", "asciiFold", "readyAwareFilter", "landUseStatusMeaning", "workUntrackedIds", "emptyStateText", "checkMissingFlags", "WORK_ACTIONS"
  , "SCOPED_SOURCES", "SCOPED_CACHE", "scopedParamValue", "scopedQuery", "scopeKey", "scopedUrl", "parseScopedAnswer", "scopedFetch", "scopedImport", "scopedChain", "loadScopedPage", "_scopedChains", "scopedView", "scopedCoverageHtml", "scopedSectionHtml"
  , "parseIssuedContactsXml", "mergeIssuedContactRows", "parseIssuedInspectionsXml", "mergeIssuedInspectionRows", "parseSiteApprovalsXml", "mergeSiteApprovalRows", "siteApprovedPermits", "siteApprovalCount", "siteUnchecked", "siteUncheckedReason", "siteUncheckedCount", "siteApprovalCountText", "siteApprovalGap", "siteApprovalTagHtml", "siteApprovalsHtml", "landUseListedWithoutTask", "issuedContactName", "inspectionsHtml", "inspectionRows", "inspectionTone", "reportCompanions", "INSPECTIONS_SOURCE"
  , "chicagoDateIso", "parseArrivalEnvelope", "arrivalTrust", "arrivalBoard", "arrivalBadge", "arrivalBoardHtml", "arrivalStopDone", "arrivalStopCalledOff", "arrivalStreet", "ARRIVAL_PROJECTION_NOTE", "arrivalsAvailable", "arrivalNextDelayMs", "arrivalFreshnessText", "arrivalChangeNotice", "arrivalFilterText", "sectionDef", "arrivalCopyRows", "ARRIVAL_COPY_COLUMNS", "ARRIVAL_PROGRESS_NOTE", "arrivalStopHtml", "parseArrivalReview", "arrivalReviewHtml", "arrivalReviewCopyRows", "ARRIVAL_REVIEW_COPY_COLUMNS", "arrivalSignedMinutes", "ARRIVAL_REVIEW_CATEGORIES", "ARRIVAL_CATEGORIES", "arrivalSearchMatch", "ARRIVAL_CLEARED_TEXT", "arrivalAttention", "arrivalAttentionLines", "ARRIVAL_ATTENTION_TEXT", "arrivalStopParentKey", "arrivalParentKey", "arrivalRecordParentKey", "arrivalParentStops", "arrivalLookup", "arrivalDetailsHtml"
  , "ACTION_KINDS", "ACTION_GROUPS", "ACTION_PRIORITIES", "PERMIT_FACTS", "INTEL_RULES", "registerIntelRule", "intelRuleProblems", "intelContext", "permitFact", "factText", "recordFindings", "snapshotFindings", "intelViews", "findingEvidence", "compareFindings", "actionRows", "actionAlsoText", "visitNow", "visitRuleId", "visitTake", "visitChanges", "visitEmpty", "visitClean", "visitRead", "visitWrite", "visitListed", "visitMark", "visitRestart", "visitRestarts", "visitLocked", "sameStaff", "visitDiff", "visitViews", "visitState", "VISIT", "VISIT_KEY", "CHANGE_KINDS", "BRIEF_ITEMS", "briefCounts", "briefHtml", "actionChangeRows", "staffCode", "actionCoverage", "actionDepartments", "actionListHtml", "actionEmptyText", "actionNoticeHtml", "actionSources", "normalizeActionPrefs", "UNASSIGNED_STAFF", "onlineAction", "recordProgress", "drawerDecisionHtml", "reviewTaskOpen", "progressHtml", "relatedRecords", "relationOfPlace", "RELATION_KINDS", "SITE_APPROVAL_PLACES", "recordDecision"
];

function extractScript(html) {
  const matches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  if (matches.length !== 1) {
    throw new Error("Expected exactly one inline <script>, found " + matches.length);
  }
  return matches[0][1];
}

// ---------------------------------------------------------------------------
// Minimal XML parser standing in for the browser's DOMParser, so
// parseReportXml() can be tested end to end in Node with no dependencies.
//
// It understands exactly what SSRS emits: nested elements carrying
// attributes (the <Details .../> rows). It does NOT implement XML in
// general (no DTDs, CDATA, or namespace resolution; elements match by local
// name). Malformed input - mismatched or unclosed tags, stray "<", no root -
// yields a document whose querySelector("parsererror") is truthy, which is
// how a browser reports a parse failure.
// ---------------------------------------------------------------------------
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return String.fromCodePoint(n);
    }
    return Object.prototype.hasOwnProperty.call(ENTITIES, e) ? ENTITIES[e] : m;
  });
}

function parseXml(text) {
  const elements = [];
  const stack = [];
  const TAG = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let last = 0, roots = 0, broken = false, m;
  while ((m = TAG.exec(text)) !== null) {
    if (/</.test(text.slice(last, m.index))) { broken = true; break; }
    last = TAG.lastIndex;
    if (m[2] === undefined) continue;                 // comment / declaration
    const closing = m[1] === "/", selfClose = m[4] === "/";
    const name = m[2].replace(/^.*:/, "");
    if (closing) {
      if (!stack.length || stack.pop() !== name) { broken = true; break; }
      continue;
    }
    const attributes = [];
    for (const a of m[3].matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attributes.push({ name: a[1], value: decodeEntities(a[2] !== undefined ? a[2] : a[3]) });
    }
    if (!stack.length) roots++;
    elements.push({ localName: name, attributes,
      getAttribute: key => (attributes.find(a => a.name === key) || {}).value || null,
      hasAttribute: key => attributes.some(a => a.name === key) });
    if (!selfClose) stack.push(name);
  }
  if (!broken && /</.test(text.slice(last))) broken = true;
  if (stack.length || roots !== 1) broken = true;
  const byName = (n) => elements.filter((e) => e.localName === n);
  return {
    documentElement: elements.length ? Object.assign(elements[0], {
      namespaceURI: elements[0].getAttribute('xmlns') || null
    }) : null,
    querySelector: (sel) => (sel === "parsererror" && broken ? { textContent: "XML parse error" } : null),
    getElementsByTagNameNS: (ns, n) => byName(n),
    getElementsByTagName: (n) => byName(n),
  };
}

class FakeDOMParser {
  parseFromString(text) { return parseXml(text); }
}

// `inject`: extra page-scope code run just before the exports, as a partial
// would be (the test-only lifecycle profile, tests/fixtures/lifecycle_profile.js).
function load(overrides, inject) {
  const html = fs.readFileSync(HTML_PATH, "utf8");
  let js = extractScript(html);
  const idx = js.lastIndexOf(TAIL);
  if (idx < 0) throw new Error("Could not find the IIFE closing '" + TAIL + "'");
  const hook = "\nglobalThis.__dash = {" + EXPORTS.join(",") + "};\n";
  js = js.slice(0, idx) + (inject ? "\n" + inject + "\n" : "") + hook + js.slice(idx);

  const noop = () => {};
  const storage = { getItem: () => null, setItem: noop, removeItem: noop };
  const document = {
    readyState: "loading",
    addEventListener: noop,
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null
  };
  const sandbox = Object.assign({
    console, document, localStorage: storage, sessionStorage: storage,
    navigator: {}, location: { search: "", href: "", hash: "" },
    setTimeout, clearTimeout, URLSearchParams, Map, Set, Date, Intl, TextEncoder, TextDecoder,
    DOMParser: FakeDOMParser
  }, overrides || {});
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(js, sandbox, { filename: "Permit_Review_Dashboard.html#script" });
  return sandbox.__dash;
}

module.exports = { load, extractScript, HTML_PATH, FakeDOMParser };
