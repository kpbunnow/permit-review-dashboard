'use strict';
// Second review (2026-11-28) follow-ups. Synthetic values only.
const test = require('node:test'), assert = require('node:assert/strict'), { load } = require('./harness');

test('LM subtask labels follow the configured parent task name, ignoring case', () => {
  const d = load(), permits = new Map();
  d.mergeLandUseRows(permits, [
    { RecordId: 'LNDUSE-2026-90101', ParentTask: 'lm agency verification', Task: 'Fire Review', TaskStatus: 'In Review', IsActive: 'Y', IsComplete: 'N' },
    { RecordId: 'LNDUSE-2026-90101', ParentTask: 'Some Other Process', Task: 'Traffic', TaskStatus: 'In Review', IsActive: 'Y', IsComplete: 'N' }
  ]);
  const labels = permits.get('LNDUSE-2026-90101').lu_tasks.map(t => t.label);
  assert.deepEqual(Array.from(labels), ['lm agency verification › Fire Review', 'Traffic']);
});

test('Historic instructions subject has no dangling separator when the address is blank', () => {
  const d = load(), t = Array.from(d.EMAIL_TEMPLATES).find(x => x.id === 'historic_instructions');
  assert.equal(t.subjectFn({ record_id: 'HIST-2026-1', address: '' }), 'HIST-2026-1 - Historic or Landmark Application Instructions');
  assert.equal(t.subjectFn({ record_id: 'HIST-2026-1', address: '1 EXAMPLE ST' }), 'HIST-2026-1 - 1 EXAMPLE ST - Historic or Landmark Application Instructions');
});

test('ASCII email folding keeps accented letters as their base letter', () => {
  const d = load();
  assert.equal(d.asciiFold('José Müller — café'), 'Jose Muller - cafe');
  assert.equal(d.asciiFold('“quoted” …'), '"quoted" ...');
});
