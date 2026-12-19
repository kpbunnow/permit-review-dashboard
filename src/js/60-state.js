// ============================================================================
// STATE — held in module-scoped vars; recomputed on filter change
// ============================================================================

var STATE = {
  permits: [],     // Array of permit objects (insertion order)
  ageDir: 1,       // 1 = newest first, -1 = oldest first
  historic: null,  // outcome of the Historic report load: {ok, rows, message}
  today: new Date(),
  lineTasks: new Map() // record id -> the task its line shows (36-record-facts.js)
};

