"use strict";
// DV7: every view the page registers is covered by a decision phase in
// docs/DECISION_COVERAGE.json, or listed there as not covered with a reason.
// A new REVIEW_TYPES entry or layout section fails here until it has
// hand-written decision cases (docs/DECISION_VERIFICATION.md). The register's
// own references and sources are checked by tests/test_decision_coverage.py.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');

const ROOT = path.join(__dirname, '../..');
const REG = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/DECISION_COVERAGE.json'), 'utf8'));
const D = load();

// Layout sections register themselves when their source is available, so
// they are found in the source rather than in SECTIONS.
function layoutSectionIds() {
  const dir = path.join(ROOT, 'src/js');
  const ids = [];
  fs.readdirSync(dir).forEach((name) => {
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    for (const m of text.matchAll(/registerLayoutSection\(\{\s*id:\s*"([^"]+)"/g)) ids.push(m[1]);
  });
  return ids;
}

function uncovered(views, reg) {
  const covered = new Set(reg.phases.flatMap((p) => p.views));
  const explained = new Set(Object.keys(reg.not_covered.views));
  return views.filter((v) => !covered.has(v) && !explained.has(v));
}

const VIEWS = Array.from(D.REVIEW_TYPES, (v) => v.id).concat(layoutSectionIds());

test('DV7: every registered view and layout section has a decision phase', () => {
  assert.ok(layoutSectionIds().includes('insp'));
  assert.deepEqual(uncovered(VIEWS, REG), []);
});

test('DV7: the register names only views the page has, each in one phase', () => {
  const all = REG.phases.flatMap((p) => p.views).concat(Object.keys(REG.not_covered.views));
  assert.deepEqual(all.filter((v) => !VIEWS.includes(v)), []);
  assert.equal(new Set(all).size, all.length, 'a view is in two phases');
  Object.values(REG.not_covered.views).forEach((why) => assert.ok(why, 'an exclusion needs a reason'));
});

test('DV7: a new view without cases is reported, then restored', () => {
  assert.deepEqual(uncovered(VIEWS.concat(['dv7probe']), REG), ['dv7probe']);
  const reg = JSON.parse(JSON.stringify(REG));
  reg.not_covered.views.dv7probe = 'synthetic';
  assert.deepEqual(uncovered(VIEWS.concat(['dv7probe']), reg), []);
});
