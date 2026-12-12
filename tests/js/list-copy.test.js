"use strict";
// 6.58: Copy list. The matching permits as a table for Excel or an email:
// one line per permit, tabs between cells, no formulas, HTML escaped.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

test('the table has the list columns and one line per permit', () => {
  const D = load();
  assert.deepEqual([...D.LIST_COPY_COLUMNS], ['Record', 'Address', 'Description', 'Staff', 'Status', 'Date', 'Days']);
  const t = D.listCopyTable([['TEST-2026-0001', '1 EXAMPLE ST', 'Deck', 'Pat Reviewer', 'Assigned', '12/01/2026', 7]]);
  assert.equal(t.text, 'Record\tAddress\tDescription\tStaff\tStatus\tDate\tDays\r\nTEST-2026-0001\t1 EXAMPLE ST\tDeck\tPat Reviewer\tAssigned\t12/01/2026\t7');
});

test('tabs and line breaks never split a cell', () => {
  const D = load();
  assert.equal(D.listCopyCell('two\tparts\r\nand a line'), 'two parts and a line');
  assert.equal(D.listCopyCell(null), '');
  assert.equal(D.listCopyCell(0), '0');
});

test('a value Excel would run as a formula is kept as text', () => {
  const D = load();
  ['=HYPERLINK("http://example.com")', '+1', '-new deck', '@SUM(A1)'].forEach(v => {
    assert.equal(D.listCopyCell(v), "'" + v);
  });
  assert.equal(D.listCopyCell('Deck - new'), 'Deck - new');
});

test('the HTML form escapes every value', () => {
  const D = load();
  const t = D.listCopyTable([['A&B', '<b>x</b>', '"q"', '', '', '', '']]);
  assert.match(t.html, /^<table border="1"/);
  assert.match(t.html, /<th>Record<\/th>/);
  assert.match(t.html, /<td>A&amp;B<\/td><td>&lt;b&gt;x&lt;\/b&gt;<\/td>/);
  assert.doesNotMatch(t.html, /<b>x/);
});
