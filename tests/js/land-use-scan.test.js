"use strict";
// TRIAL-93-L: Site Plan's answer is read by the shared scanner; DOMParser reads
// whatever that hands over. The cases and their rows are written by hand
// (tests/fixtures/land_use_scan_cases.cjs); the browser area landuse compares
// the same cases with Chromium's own DOMParser.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load, FakeDOMParser} = require('./harness');
const {CASES} = require('../fixtures/land_use_scan_cases.cjs');

let parsed = 0;
const D = load({DOMParser: class extends FakeDOMParser { parseFromString(text) { parsed++; return super.parseFromString(text); } }});
const plain = v => JSON.parse(JSON.stringify(v));

test('TRIAL-93-L: every Site Plan answer gives its hand-written rows or message, by the expected reader', () => {
  for (const c of CASES.filter(x => !x.browserOnly)) {
    parsed = 0;
    if (c.error) {
      assert.throws(() => D.parseLandUseXml(c.text, 'The Site Plan report'), e => e.stage === 'parse' && c.error.test(e.message), c.name);
    } else {
      const rows = D.parseLandUseXml(c.text, 'The Site Plan report');
      assert.deepEqual(plain(rows), plain(c.rows), c.name);
      assert.equal(rows.via, c.via || '', c.name + ': via');
    }
    assert.equal(parsed, c.by === 'parser' ? 1 : 0, c.name + ': answers read by DOMParser');
  }
});

test('TRIAL-93-L: the scanner hands over exactly the answers marked for DOMParser', () => {
  for (const c of CASES.filter(x => x.by !== 'neither')) {
    assert.equal(D.scanLandUseRows(c.text, 'X') === null, c.by === 'parser', c.name);
  }
  assert.ok(CASES.filter(c => c.by === 'parser').length >= 8);
});
