// Compatibility fixture: v5.90's history-write guard, frozen from commit
// de7ab756ef6947fa80cf9adc33ee02c1854efb8b. The notes format remains v1.
// Injected only by tests to prove an older writer preserves a v2 envelope.
function workMergedHistory(latest){
  try {
    var raw = localStorage.getItem(WORK_HISTORY_KEY);
    var prior = raw ? JSON.parse(raw) : latest;
    if (raw && prior.version !== 1) throw new Error("Unsupported history");
    return { history: workMergeHistory(WORK, prior), error: "" };
  } catch (ignored) {
    return { history: null, error: "Personal tracking saved; existing change history could not be read and was preserved." };
  }
}
