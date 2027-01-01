"use strict";
// FND-04: a value the program does not know never makes a record ready, paid
// or complete. Every status, flag, amount, count and date column named in
// tools/data_contracts.py is given values outside its contract, in every row
// of the decision cases' answers, and the records of every view are judged
// again by the page's own code. A refused answer is a pass: nothing is shown
// as if it were true (the page keeps the last good answer and says so).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const W = require('./view-worlds.js');

const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const KINDS = JSON.parse(execFileSync(PYTHON, ['-c',
  'import sys,json; sys.path[:0]=["tools"]; import data_contracts as d; print(json.dumps({r: d.columns(r) for r in d.CONTRACTS}))'],
  {cwd: path.join(__dirname, '../..'), encoding: 'utf8'}));
const REPORT = {main: 'active_workflow', landuse: 'land_use', issuedInspections: 'issued_inspections'};
const OUTSIDE = {status: ['Zzz Unknown', ''], money: ['abc', ''], count: ['abc', '', '-1'], date: ['not a date', ''], list: ['X', '']};

// Decided, or not possible: each with its reason.
const KNOWN = {
  'issuance RecordStatus ""': 'a record status that is not reported holds nothing back (issuance cases S03, K12, K13)',
  'certificates CoTaskReopened ""': 'the query always answers Y, N or U; any other text is "verify"',
};

// view and record: does the list say nothing more is needed before issuing, or that the review is done?
function good(s){
  const D = s.D, out = new Set();
  for (const v of D.REVIEW_TYPES) for (const p of s.records) {
    // The Issued Permits queues are follow-up lists: none of their cards says finished.
    if (v.track === 'isd' || !D.permitInReviewType(p, v.id)) continue;
    const t = D.selectedTask(p, v.track);
    if (!t) continue;
    const certificate = v.id === 'co' && t.cat !== 'Needs Review';
    if (certificate || t.sub === 'Ready To Issue' || t.cat === 'Approved \u2013 Awaiting Other Review') out.add(v.id + ' ' + p.record_id);
  }
  return out;
}

for (const world of Object.keys(W.WORLDS)) {
  test('FND-04: unknown, missing and unreadable values never make a record look done: ' + world, () => {
    const before = good(W.world(world)), seen = [];
    for (const [id] of W.WORLDS[world][1]) {
      const kinds = KINDS[REPORT[id] || id], prefix = id === 'landuse' ? 'Det_' : '';
      for (const [column, kind] of Object.entries(kinds)) for (const value of OUTSIDE[Array.isArray(kind) ? 'list' : kind] || []) {
        const name = [id, column, JSON.stringify(value)].join(' ');
        let after;
        try {
          after = good(W.world(world, null, null, (t, of) => of === id ? t.replace(new RegExp('( ' + prefix + column + '=")[^"]*"', 'g'), '$1' + value + '"') : t));
        } catch (e) {
          assert.match(e.message, /layout|lacks/, name);
          continue;
        }
        const added = [...after].filter(x => !before.has(x));
        if (added.length && KNOWN[name]) seen.push(name);
        else assert.deepEqual(added.slice(0, 3), [], name);
      }
    }
    assert.deepEqual(seen.sort(), Object.keys(KNOWN).filter(k => W.WORLDS[world][1].some(([id]) => k.startsWith(id + ' '))).sort(), 'an exception no longer needed is removed');
    assert.ok(world === 'intake' || world === 'issued' || before.size, 'there are finished records to compare');
  });
}

test('FND-04: an amount that is not reported is never shown as $0.00', () => {
  let shown = 0;
  for (const [world, id, column] of [['reviews', 'main', 'BALANCE_DUE'], ['issuance', 'issuance', 'Balance'], ['intake', 'intake', 'Balance'], ['issued', 'issued', 'Balance']]) {
    for (const value of ['', 'abc']) {
      const s = W.world(world, null, null, (t, of) => of === id ? t.replace(new RegExp('( ' + column + '=")[^"]*"', 'g'), '$1' + value + '"') : t);
      for (const v of s.D.REVIEW_TYPES) for (const p of s.records.filter(p => s.D.permitInReviewType(p, v.id)).slice(0, 3)) {
        shown++;
        assert.doesNotMatch(s.D.drawerHtml(p, v.id).replace(/<[^>]+>/g, ' '), /Balance[^$]{0,30}\$0\.00/, v.id + ' ' + p.record_id + ' ' + JSON.stringify(value));
        assert.doesNotMatch(s.D.listCopyRow(W.rowOf(s.D, p), v.id).join(' '), /\$0\.00/, v.id + ' ' + p.record_id);
      }
    }
  }
  assert.ok(shown > 20);
});
