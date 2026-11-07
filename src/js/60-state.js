// ============================================================================
// STATE — held in module-scoped vars; recomputed on filter change
// ============================================================================

var STATE = {
  permits: [],     // Array of permit objects (insertion order)
  ageDir: 1,       // 1 = newest first, -1 = oldest first
  today: new Date()
};

