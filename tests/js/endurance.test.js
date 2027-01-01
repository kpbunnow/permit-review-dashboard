"use strict";
// The judgement of the endurance tool (tools/endurance.cjs): what counts as growth.
// The tool itself is run by hand (docs/maintenance/RELIABILITY_ASSESSMENT_7_96.md).
const test = require('node:test');
const assert = require('node:assert/strict');
const {trend} = require('../../tools/endurance.cjs');

const series = (n, f) => Array.from({length: n}, (_, i) => f(i));

test('steady growth is found, and a warm-up, one high reading or noise is not', () => {
  const noise = i => [0, .4, -.3, .2, -.1][i % 5];
  assert.equal(trend(series(18, i => 8 + i), 2).grows, true);
  assert.equal(trend(series(18, i => 8 + i + 3 * noise(i)), 2).grows, true);
  assert.equal(trend(series(18, i => i < 6 ? 2 + i : 8 + noise(i)), 2).grows, false, 'a warm-up that ends');
  assert.equal(trend(series(18, i => i === 15 ? 30 : 8), 2).grows, false, 'one high reading');
  assert.equal(trend(series(18, i => 8 + 5 * noise(i)), 2).grows, false, 'noise');
  assert.equal(trend(series(18, i => 8 + i * .01), 2).grows, false, 'less than is worth looking at');
  assert.deepEqual(trend(series(7, i => i * 10), 2), {enough: false, grows: false}, 'too few readings say nothing');
});
